import { programSkills } from "./profileSkills";
import { useEffect, useState } from "react";
import {
  collection,
  doc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
} from "./dataStore";
import { auth, db } from "./firebase";
import { withTimeout } from "./authSupport";
export function useTeamFeed(
  path,
  uid,
  filters = [],
  size = 100,
  ordering = null,
) {
  const key = JSON.stringify([path, uid, filters, size, ordering]);
  const [state, setState] = useState({
    key: "",
    items: [],
    loading: true,
    error: "",
    cached: false,
  });
  useEffect(() => {
    setState({
      key,
      items: [],
      loading: !!db && !!uid && !!path,
      error: !db
        ? "Sign-in and the application API are not configured. Open setup to connect this application."
        : "",
      cached: false,
    });
    if (!db || !uid || !path) return;
    let active = true;
    const timer = setTimeout(() => {
      if (active)
        setState({
          key,
          items: [],
          loading: false,
          error:
            "Could not confirm live records. Check your connection and reload.",
          cached: false,
        });
    }, 12000);
    const constraints = filters.map(([field, op, value]) =>
      where(field, op, value),
    );
    const stop = onSnapshot(
      query(
        collection(db, path),
        ...constraints,
        ...(ordering ? [orderBy(...ordering)] : []),
        limit(size),
      ),
      { includeMetadataChanges: true },
      (s) => {
        if (!s.metadata.fromCache || s.docs.length) clearTimeout(timer);
        if (active)
          setState({
            key,
            items: s.docs.map((d) => ({ id: d.id, ...d.data() })),
            loading: s.metadata.fromCache && s.docs.length === 0,
            error: "",
            cached: s.metadata.fromCache,
          });
      },
      (error) => {
        clearTimeout(timer);
        if (active)
          setState({
            key,
            items: [],
            loading: false,
            error:
              error.code === "failed-precondition"
                ? "Team information is temporarily unavailable. Please try again later."
                : error.code === "permission-denied"
                  ? "This information is unavailable for your account. Refresh or sign in again."
                  : "Could not load live records. Check your connection and try again.",
            cached: false,
          });
      },
    );
    return () => {
      active = false;
      clearTimeout(timer);
      stop();
    };
  }, [key]);
  return state.key === key
    ? state
    : { items: [], loading: true, error: "", cached: false };
}
export function validatedPublicProfile(user, profile) {
  if (!user || !profile?.name?.trim())
    throw new Error("Complete your profile name first.");
  const skills = profile.skills || [];
  if (
    !Array.isArray(skills) ||
    skills.length > 20 ||
    skills.some(
      (s) =>
        typeof s !== "string" || !s.trim() || s.length > 60 || /[\r\n]/.test(s),
    )
  )
    throw new Error("Review your profile skills first.");
  return {
    uid: user.uid,
    name: profile.name,
    skills,
    ...(programSkills(profile).length
      ? { suggestedSkills: programSkills(profile) }
      : {}),
    updatedAt: serverTimestamp(),
  };
}
export async function publishMember(user, profile) {
  if (!db) throw new Error("Connect your account and application database first.");
  await runTransaction(db, async (tx) => {
    const pref = await tx.get(doc(db, "discoveryPreferences", user.uid));
    if (pref.exists())
      tx.update(doc(db, "discoveryPreferences", user.uid), {
        discoverable: true,
        updatedAt: serverTimestamp(),
      });
    tx.set(doc(db, "memberProfiles", user.uid), {
      ...validatedPublicProfile(user, profile),
      ...(pref.exists() && pref.data().shareDetails
        ? { details: pref.data().details }
        : {}),
    });
  });
}
export async function hideMember(uid) {
  await runTransaction(db, async (tx) => {
    const preferences = doc(db, "discoveryPreferences", uid);
    const saved = await tx.get(preferences);
    // Preserve an explicit visibility choice so trusted import syncs cannot undo it.
    if (!saved.exists())
      tx.set(preferences, {
        uid,
        shareDetails: false,
        discoverable: false,
        updatedAt: serverTimestamp(),
        details: {
          desiredRole: "",
          domain: "",
          experience: "",
          college: "",
          degree: "",
          year: "",
          location: "",
          photoUrl: "",
          achievements: [],
          seeking: [],
          passions: [],
        },
      });
    if (saved.exists())
      tx.update(preferences, {
        discoverable: false,
        updatedAt: serverTimestamp(),
      });
    tx.delete(doc(db, "memberProfiles", uid));
  });
}
export async function connectMember(uid, target) {
  if (!uid || !target || uid === target)
    throw new Error("Choose another member.");
  const id = uid + "_" + target,
    reverse = target + "_" + uid;
  await runTransaction(db, async (tx) => {
    const a = await tx.get(doc(db, "connections", id));
    const b = await tx.get(doc(db, "connections", reverse));
    if (a.exists() || b.exists())
      throw new Error("A connection already exists. Check Connections.");
    tx.set(doc(db, "connections", id), {
      fromId: uid,
      toId: target,
      status: "pending",
      blockedBy: "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
}
export async function connectionDecision(id, status) {
  if (
    !["pending", "accepted", "declined", "withdrawn", "blocked"].includes(
      status,
    )
  )
    throw new Error("Invalid connection decision.");
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "connections", id),
      snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Connection unavailable.");
    tx.update(ref, {
      status,
      blockedBy: status === "blocked" ? auth.currentUser.uid : "",
      updatedAt: serverTimestamp(),
    });
  });
}
export async function openDirect(connection) {
  const id = "dm_" + connection.id,
    ref = doc(db, "conversations", id);
  await runTransaction(db, async (tx) => {
    const current = await tx.get(ref);
    if (current.exists()) return;
    tx.set(ref, {
      kind: "direct",
      connectionId: connection.id,
      members: [connection.fromId, connection.toId],
      createdAt: serverTimestamp(),
    });
  });
  return id;
}
export async function createGroup(uid, title) {
  const name = String(title || "").trim();
  if (!name || name.length > 100)
    throw new Error("Enter a group name of up to 100 characters.");
  const ref = doc(collection(db, "conversations"));
  await setDoc(ref, {
    kind: "group",
    title: name,
    ownerId: uid,
    members: [uid],
    status: "active",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}
export async function inviteToGroup(group, studentId) {
  if (group.members.includes(studentId))
    throw new Error("This member is already in the group.");
  const ref = doc(db, "groupInvites", group.id + "_" + studentId);
  await runTransaction(db, async (tx) => {
    const old = await tx.get(ref);
    if (old.exists()) {
      if (old.data().status === "pending")
        throw new Error("An invitation is already pending.");
      tx.update(ref, { status: "pending", updatedAt: serverTimestamp() });
    } else
      tx.set(ref, {
        groupId: group.id,
        ownerId: group.ownerId,
        studentId,
        status: "pending",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
  });
}
export async function answerInvite(invite, status) {
  if (!["accepted", "declined"].includes(status))
    throw new Error("Invalid invitation response.");
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "groupInvites", invite.id);
    const request = await tx.get(ref);
    if (!request.exists() || request.data().status !== "pending")
      throw new Error("This invitation is no longer available.");
    if (status === "accepted") {
      const groupRef = doc(db, "conversations", invite.groupId);
      const group = await tx.get(groupRef);
      if (!group.exists() || group.data().status !== "active")
        throw new Error(
          "This group is no longer available. You can decline this invitation.",
        );
      if (group.data().members.length >= 12)
        throw new Error("This group has reached its 12-member limit.");
      tx.update(groupRef, {
        members: [...group.data().members, invite.studentId],
        updatedAt: serverTimestamp(),
      });
    }
    tx.update(ref, { status, updatedAt: serverTimestamp() });
  });
}
export async function updateGroup(group, action, uid) {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "conversations", group.id),
      snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Group unavailable.");
    if (action === "archive")
      tx.update(ref, { status: "archived", updatedAt: serverTimestamp() });
    else
      tx.update(ref, {
        members: snap.data().members.filter((id) => id !== uid),
        updatedAt: serverTimestamp(),
      });
  });
}
export async function sendTeamMessage(
  conversationId,
  messageId,
  uid,
  name,
  text,
) {
  if (!String(name || "").trim())
    throw new Error("Complete your profile name first.");
  const value = String(text || "").trim();
  if (!value || value.length > 1500)
    throw new Error("Write a message of up to 1,500 characters.");
  const ref = doc(db, "conversations", conversationId, "messages", messageId);
  await withTimeout(
    runTransaction(db, async (tx) => {
      const old = await tx.get(ref);
      if (old.exists()) return;
      tx.set(ref, {
        senderId: uid,
        senderName: name,
        text: value,
        createdAt: serverTimestamp(),
      });
    }),
    "chat/send-timeout",
    15000,
  );
}

export async function revokeGroupInvite(id) {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, "groupInvites", id),
      snap = await tx.get(ref);
    if (!snap.exists() || snap.data().status !== "pending")
      throw new Error("Invitation is no longer pending.");
    tx.update(ref, { status: "revoked", updatedAt: serverTimestamp() });
  });
}
