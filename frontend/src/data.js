import { useEffect, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  runTransaction,
  serverTimestamp,
  setDoc,
  deleteDoc,
} from "firebase/firestore";
import { db, configured } from "./firebase";
import { mergeOpportunityCatalog } from "./externalCatalog";
import { httpsLink } from "./communityData";
import { isOpen } from "./domain";
import { useCareerPage } from "./careerData";
export function useOpportunities() {
  const page = useCareerPage("opportunities", null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  return {
    ...page,
    items: mergeOpportunityCatalog(configured ? page.items : [], now),
    retry: page.refresh,
  };
}
export function useOwned(collectionName, uid) {
  const [state, setState] = useState({
    items: [],
    loading: !!uid,
    error: null,
  });
  useEffect(() => {
    setState({ items: [], loading: !!uid, error: null });
    if (!db || !uid) return;
    return onSnapshot(
      query(collection(db, collectionName), where("studentId", "==", uid)),
      (s) =>
        setState({
          items: s.docs.map((d) => ({ ...d.data(), id: d.id })),
          loading: false,
          error: null,
        }),
      (error) => setState({ items: [], loading: false, error }),
    );
  }, [collectionName, uid]);
  return state;
}
export async function applyToOpportunity(
  user,
  profile,
  opportunity,
  coverNote,
) {
  if (opportunity?.external)
    throw new Error(
      "Apply through the official employer or organizer website.",
    );
  if (!db || !user) throw new Error("Sign in first.");
  if (
    !profile?.name ||
    !profile?.college ||
    !(profile?.resumeId || profile?.resumePath || profile?.resumeUrl)
  )
    throw new Error(
      "Complete your name, college and résumé in your profile first.",
    );
  if (profile.resumeId) {
    const { jobsCommand } = await import("./jobs/jobsApi");
    return jobsCommand("applyPlatformOpportunity", { opportunityId: opportunity.id, coverNote });
  }
  const resumeUrl = httpsLink(profile.resumeUrl || "");
  const ref = doc(db, "applications", user.uid + "_" + opportunity.id);
  await runTransaction(db, async (transaction) => {
    const [existing, listing] = await Promise.all([
      transaction.get(ref),
      transaction.get(doc(db, "opportunities", opportunity.id)),
    ]);
    if (existing.exists())
      throw new Error("You have already applied to this opportunity.");
    if (!listing.exists() || !isOpen(listing.data()))
      throw new Error("This opportunity is no longer accepting applications.");
    transaction.set(ref, {
      studentId: user.uid,
      opportunityId: opportunity.id,
      opportunityTitle: listing.data().title,
      organization: listing.data().organization,
      studentName: profile.name,
      college: profile.college,
      resumePath: profile.resumePath || "",
      resumeUrl,
      coverNote,
      status: "submitted",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
}
export async function toggleSaved(uid, item, saved) {
  const ref = doc(db, "bookmarks", uid + "_" + item.id);
  if (saved) await deleteDoc(ref);
  else
    await setDoc(ref, {
      studentId: uid,
      opportunityId: item.id,
      ...(item.external || item.bookmarkSource === "directory"
        ? {
            source:
              item.bookmarkSource === "directory" ? "directory" : "external",
            sourceUrl: httpsLink(item.sourceUrl, !!item.external),
          }
        : {}),
      title: item.title,
      organization: item.organization,
      type: item.type,
      createdAt: serverTimestamp(),
    });
}
