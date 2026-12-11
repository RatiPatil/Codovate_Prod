import { useCallback, useEffect, useRef, useState } from "react";
import { collection, doc, documentId, getDocs, limit, onSnapshot, orderBy, query, startAfter, where } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions, httpsCallable } from "firebase/functions";
import { genUploader } from "uploadthing/client";
import { app, auth, db } from "../firebase";
import { useSession } from "../session";

const PAGE_SIZE = 20;
const functions = app ? getFunctions(app, "asia-south1") : null;
if (functions && import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === "true") {
  connectFunctionsEmulator(functions, "127.0.0.1", 5001);
}
const scopes = { public: "jobPosts", employer: "jobPosts", applications: "jobApplications", received: "jobApplications", saved: "jobBookmarks" };
const readableCollections = new Set(["jobPosts", "jobApplicantProfiles", "jobEmployerProfiles", "jobBookmarks"]);
export const normalizeJobSearch = (value) => String(value || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
export function jobError(error) {
  const code = String(error?.code || "");
  if (/resource-exhausted|quota/i.test(code)) return "The jobs service has reached its usage limit. Please try again later.";
  if (/unavailable|network|deadline-exceeded/i.test(code)) return "The jobs service could not be reached. Please check your connection and retry.";
  if (/unauthenticated/i.test(code)) return "Please sign in again to continue.";
  if (/permission-denied/i.test(code)) return "You do not have access to this record.";
  if (/not-found/i.test(code)) return "This job or record is no longer available.";
  if (/functions\/(internal|unknown)/.test(code)) return "The jobs service is not available yet. Please try again later.";
  return error?.message || "Could not complete this request. Please try again.";
}
function requireAccount() {
  if (!auth?.currentUser || !functions) throw new Error("Sign in to your Codovate account to continue.");
  return auth.currentUser;
}
export async function jobsCommand(action, values = {}) {
  requireAccount();
  const response = await httpsCallable(functions, "jobsCommand", { timeout: 30000 })({ ...values, action });
  return response.data;
}
export async function openJobResume(resumeId, applicationId, applicationSource) {
  requireAccount();
  const response = await httpsCallable(functions, "jobsResumeDownload", { timeout: 30000 })({ resumeId, ...(applicationId ? { applicationId } : {}), ...(applicationSource ? { applicationSource } : {}) });
  const url = new URL(response.data.url);
  if (url.protocol !== "https:") throw new Error("Could not open this résumé securely.");
  return url.href;
}
export async function uploadJobFile(kind, file, onProgress = () => {}) {
  const user = requireAccount();
  const endpoint = { logo: "employerLogo", banner: "employerBanner", avatar: "applicantAvatar", resume: "resume", profilePhoto: "profileAvatar", profileBanner: "profileBanner" }[kind];
  if (!endpoint || !(file instanceof File)) throw new Error("Choose a valid file to upload.");
  const pdf = kind === "resume";
  if (file.size <= 0 || file.size > (pdf ? 5 : 4) * 1024 * 1024) throw new Error(pdf ? "Choose a non-empty PDF up to 5 MB." : "Choose a non-empty image up to 4 MB.");
  if (pdf) {
    if (file.type !== "application/pdf" || !/\.pdf$/i.test(file.name) || await file.slice(0, 5).text() !== "%PDF-") throw new Error("Choose a valid PDF résumé.");
  } else if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choose a JPG, PNG or WebP image.");
  const token = await user.getIdToken();
  const uploader = genUploader({ url: new URL("/api/jobs-uploads", window.location.origin) });
  const files = await uploader.uploadFiles(endpoint, {
    files: [file], headers: { Authorization: `Bearer ${token}` },
    onUploadProgress: ({ totalProgress }) => onProgress(totalProgress),
  });
  if (auth.currentUser?.uid !== user.uid) throw new Error("Your account changed during the upload. Please sign in and retry.");
  const data = files[0]?.serverData;
  if (!data?.assetId) throw new Error("The upload could not be confirmed. Please retry.");
  onProgress(100);
  return { assetId: data.assetId, name: file.name };
}
export function jobListConstraints(scope, uid, filters = {}, jobId) {
  const constraints = [];
  if (!scopes[scope]) throw new Error("Unknown jobs list.");
  const search = normalizeJobSearch(filters.search);
  if (scope === "public") {
    constraints.push(where("status", "==", "published"));
    for (const field of ["mode", "employmentType", "experienceLevel"]) {
      if (filters[field] && !/^all|^any/i.test(filters[field])) constraints.push(where(field, "==", filters[field]));
    }
    const city = normalizeJobSearch(filters.location);
    if (city) constraints.push(where("locationSearch", "==", city));
    if (search) constraints.push(where("titleSearch", ">=", search), where("titleSearch", "<=", search + "\uf8ff"));
  } else {
    if (!uid) throw new Error("Sign in to view your jobs workspace.");
    constraints.push(where(scope === "employer" ? "ownerId" : scope === "received" ? "employerId" : "applicantId", "==", uid));
    if (scope === "received" && jobId) constraints.push(where("jobId", "==", jobId));
  }
  const titleSort = scope === "public" && search;
  constraints.push(orderBy(titleSort ? "titleSearch" : "createdAt", titleSort ? "asc" : "desc"), orderBy(documentId(), titleSort ? "asc" : "desc"));
  return constraints;
}
export function useJobsList({ scope = "public", jobId, filters = {} } = {}) {
  const { user } = useSession();
  const filterKey = JSON.stringify({ search: filters.search || "", location: filters.location || "", mode: filters.mode || "", employmentType: filters.employmentType || "", experienceLevel: filters.experienceLevel || "" });
  const key = `${scope}:${user?.uid || "guest"}:${jobId || ""}:${filterKey}`;
  const [request, setRequest] = useState({ key, page: 1, revision: 0 });
  const [state, setState] = useState({ key: "", items: [], loading: true, error: null, hasNext: false });
  const cursors = useRef({ key: "", pages: [] });
  const page = request.key === key ? request.page : 1;
  useEffect(() => {
    let active = true;
    if (cursors.current.key !== key) cursors.current = { key, pages: [] };
    setState({ key, items: [], loading: true, error: null, hasNext: false });
    if (!db || (scope !== "public" && !user)) {
      setState({ key, items: [], loading: false, error: !db ? new Error("Connect Firebase to browse employer-posted jobs.") : null, hasNext: false });
      return;
    }
    async function load() {
      try {
        const constraints = jobListConstraints(scope, user?.uid, JSON.parse(filterKey), jobId);
        if (page > 1) {
          const cursor = cursors.current.pages[page - 2];
          if (!cursor) throw new Error("This page changed. Refresh the list and try again.");
          constraints.push(startAfter(cursor));
        }
        const result = await getDocs(query(collection(db, scopes[scope]), ...constraints, limit(PAGE_SIZE + 1)));
        if (!active) return;
        const docs = result.docs.slice(0, PAGE_SIZE);
        cursors.current.pages[page - 1] = docs.at(-1);
        setState({ key, items: docs.map((d) => ({ ...d.data(), id: d.id })), loading: false, error: null, hasNext: result.docs.length > PAGE_SIZE });
      } catch (error) {
        if (active) setState({ key, items: [], loading: false, error, hasNext: false });
      }
    }
    load();
    return () => { active = false; };
  }, [key, page, request.revision]);
  const refresh = useCallback(() => {
    cursors.current = { key, pages: [] };
    setRequest((previous) => ({ key, page: 1, revision: previous.revision + 1 }));
  }, [key]);
  const ready = state.key === key;
  return {
    items: ready ? state.items : [], loading: !ready || state.loading, error: ready ? state.error : null,
    page, hasNext: ready && state.hasNext, hasPrevious: page > 1,
    next: () => { if (ready && !state.loading && state.hasNext) setRequest((r) => ({ key, page: page + 1, revision: r.revision })); },
    previous: () => { if (page > 1 && !state.loading) setRequest((r) => ({ key, page: page - 1, revision: r.revision })); },
    refresh,
  };
}
export function useJobDocument(collectionName, id) {
  const { user } = useSession();
  const key = `${collectionName}:${id || ""}:${user?.uid || "guest"}`;
  const [state, setState] = useState({ key: "", item: null, loading: true, error: null });
  useEffect(() => {
    setState({ key, item: null, loading: !!id, error: null });
    if (!id) return;
    if (!db || !readableCollections.has(collectionName)) {
      setState({ key, item: null, loading: false, error: new Error("The jobs service is not configured.") });
      return;
    }
    if (collectionName !== "jobPosts" && !user) {
      setState({ key, item: null, loading: false, error: null });
      return;
    }
    return onSnapshot(doc(db, collectionName, id), (snapshot) => setState({ key, item: snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null, loading: false, error: null }), (error) => setState({ key, item: null, loading: false, error }));
  }, [key]);
  return state.key === key ? state : { key, item: null, loading: true, error: null };
}
