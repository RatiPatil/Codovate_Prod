// Local emulator authorization checks. Uses an isolated project, never production.
import { readFile } from "node:fs/promises";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, setDoc, updateDoc, getDoc, serverTimestamp, Timestamp, writeBatch, deleteField, setLogLevel } from "firebase/firestore";
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8180").split(":");
if (!["127.0.0.1", "localhost"].includes(host)) throw new Error("Rules tests require a local emulator.");
setLogLevel("silent");
const env = await initializeTestEnvironment({ projectId: "demo-codovate-profile-media", firestore: { host, port: Number(port), rules: await readFile(new URL("../firestore.rules", import.meta.url), "utf8") } });
let checks = 0;
const pass = async (value) => { await assertSucceeds(value); checks++; };
const fail = async (value) => { await assertFails(value); checks++; };
const photoUrl = "https://test-app.ufs.sh/f/alice-avatar.png";
const bannerUrl = "https://test-app.ufs.sh/f/alice-banner.png";
const otherPhoto = "https://test-app.ufs.sh/f/bob-avatar.png";
const details = { desiredRole: "Developer", domain: "Web Development", experience: "Beginner", college: "Test College", year: "Second year", location: "Pune", photoUrl, achievements: [], seeking: [], passions: ["Open Source"] };
const time = Timestamp.fromDate(new Date("2026-12-10T00:00:00Z"));
const user = { name: "ALICE STUDENT", email: "alice@example.com", college: "Test College", degree: "MCA", graduationYear: "2027", city: "Pune", bio: "", skills: ["React"], portfolio: "", resumePath: "", resumeUrl: "", photoAssetId: "alice-avatar.png", photoUrl, bannerAssetId: "alice-banner.png", bannerUrl, mediaVersion: 1, resumeId: "private-resume", resumeProvider: "uploadthing", resumeVersion: 1, teammateCard: { photoUrl, achievements: [], passions: ["Open Source"] }, createdAt: time, updatedAt: time };
try {
  await env.clearFirestore();
  const alice = env.authenticatedContext("alice", { email: "alice@example.com" }).firestore();
  const legacy = env.authenticatedContext("legacy").firestore();
  const managedLink = env.authenticatedContext("managed-link").firestore();
  const bob = env.authenticatedContext("bob").firestore();
  const guest = env.unauthenticatedContext().firestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, "users/alice"), user);
    const legacyUser = { ...user, teammateCard: { photoUrl: "", achievements: [], passions: [] } };
    for (const field of ["photoAssetId", "photoUrl", "bannerAssetId", "bannerUrl", "mediaVersion", "resumeId", "resumeProvider", "resumeVersion"]) delete legacyUser[field];
    await setDoc(doc(db, "users/legacy"), legacyUser);
    await setDoc(doc(db, "users/managed-link"), { ...legacyUser, resumeId: "", resumeProvider: "link", resumeVersion: 1, resumeUrl: "https://portfolio.example/resume.pdf" });
    await setDoc(doc(db, "jobUploadAssets/alice-avatar.png"), { ownerId: "alice", kind: "profileAvatar", url: photoUrl });
    await setDoc(doc(db, "jobUploadAssets/bob-avatar.png"), { ownerId: "bob", kind: "profileAvatar", url: otherPhoto });
    await setDoc(doc(db, "discoveryPreferences/alice"), { uid: "alice", details, shareDetails: true, discoverable: true, updatedAt: time });
    await setDoc(doc(db, "memberProfiles/alice"), { uid: "alice", name: user.name, skills: user.skills, details, updatedAt: time });
  });
  await pass(updateDoc(doc(alice, "users/alice"), { bio: "I enjoy building useful products.", teammateCard: { ...user.teammateCard, achievements: ["Hackathon Participant"] }, updatedAt: serverTimestamp() }));
  await fail(updateDoc(doc(alice, "users/alice"), { resumeUrl: "https://public.example/private.pdf", updatedAt: serverTimestamp() }));
  await fail(updateDoc(doc(alice, "users/alice"), { resumePath: "resumes/alice/resume.pdf", updatedAt: serverTimestamp() }));
  await fail(updateDoc(doc(managedLink, "users/managed-link"), { resumeUrl: "", updatedAt: serverTimestamp() }));
  await fail(updateDoc(doc(managedLink, "users/managed-link"), { resumeUrl: "https://other.example/changed.pdf", updatedAt: serverTimestamp() }));
  await pass(updateDoc(doc(managedLink, "users/managed-link"), { bio: "Profile edits preserve the server-managed résumé.", updatedAt: serverTimestamp() }));
  await pass(updateDoc(doc(legacy, "users/legacy"), { resumeUrl: "https://legacy.example/resume.pdf", updatedAt: serverTimestamp() }));
  for (const patch of [
    { photoAssetId: "bob-avatar.png" }, { photoUrl: otherPhoto }, { bannerAssetId: "other-banner.png" }, { bannerUrl: "https://example.com/banner.png" },
    { mediaVersion: 2 }, { resumeId: "other-resume" }, { resumeProvider: "link" }, { resumeVersion: 2 }, { photoAssetId: deleteField() },
  ]) await fail(updateDoc(doc(alice, "users/alice"), { ...patch, updatedAt: serverTimestamp() }));
  await fail(updateDoc(doc(alice, "users/alice"), { teammateCard: { ...user.teammateCard, photoUrl: otherPhoto }, updatedAt: serverTimestamp() }));
  await fail(updateDoc(doc(alice, "users/alice"), { teammateCard: { ...user.teammateCard, photoUrl: "https://arbitrary.example/tracker.png" }, updatedAt: serverTimestamp() }));
  await fail(updateDoc(doc(bob, "users/alice"), { bio: "Not mine", updatedAt: serverTimestamp() }));
  await fail(getDoc(doc(bob, "users/alice")));
  await fail(getDoc(doc(guest, "users/alice")));
  await fail(getDoc(doc(alice, "jobUploadAssets/alice-avatar.png")));

  const copy = writeBatch(alice);
  const nextDetails = { ...details, achievements: ["Hackathon Participant"] };
  copy.update(doc(alice, "discoveryPreferences/alice"), { details: nextDetails, updatedAt: serverTimestamp() });
  copy.update(doc(alice, "memberProfiles/alice"), { details: nextDetails, updatedAt: serverTimestamp() });
  await pass(copy.commit());
  await pass(getDoc(doc(bob, "memberProfiles/alice")));
  const spoof = writeBatch(alice);
  const forgedDetails = { ...nextDetails, photoUrl: otherPhoto };
  spoof.update(doc(alice, "discoveryPreferences/alice"), { details: forgedDetails, updatedAt: serverTimestamp() });
  spoof.update(doc(alice, "memberProfiles/alice"), { details: forgedDetails, updatedAt: serverTimestamp() });
  await fail(spoof.commit());
  const hide = writeBatch(alice);
  hide.update(doc(alice, "discoveryPreferences/alice"), { discoverable: false, updatedAt: serverTimestamp() });
  hide.delete(doc(alice, "memberProfiles/alice"));
  await pass(hide.commit());
  await fail(setDoc(doc(alice, "memberProfiles/alice"), { uid: "alice", name: user.name, skills: user.skills, details: nextDetails, updatedAt: serverTimestamp() }));
  await fail(getDoc(doc(guest, "memberProfiles/alice")));

  await fail(setDoc(doc(alice, "applications/alice_private-job"), { studentId: "alice", opportunityId: "private-job", opportunityTitle: "Developer", organization: "Company", studentName: user.name, college: user.college, resumePath: "", resumeUrl: "", resumeId: "other-resume", resumeProvider: "uploadthing", coverNote: "", status: "submitted", createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
  console.log(`Main profile media rules passed: ${checks} authorization checks.`);
} finally { await env.cleanup(); }
