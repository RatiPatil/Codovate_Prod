import { randomUUID } from "node:crypto";
import { z } from "zod";

export class JobsError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const fail = (code, message) => { throw new JobsError(code, message); };
const text = (max, min = 0) => z.string().trim().min(min).max(max);
const id = text(128, 1).regex(/^[A-Za-z0-9_-]+$/);
const applicationId = text(300, 1).regex(/^[^/\u0000-\u001f]+$/);
const assetId = z.string().trim().max(512).regex(/^[A-Za-z0-9._~-]*$/).default("");
const optionalUrl = z.union([z.literal(""), z.url().max(500).refine((value) => { try { return new URL(value).protocol === "https:"; } catch { return false; } }, "Use an HTTPS URL.")]).default("");
const skills = z.array(text(60, 1)).max(20).transform((list) => [...new Set(list)]);
const version = z.number().int().min(0).optional();
export const employerSchema = z.object({
  companyName: text(150, 2), headline: text(180).default(""), website: optionalUrl,
  location: text(180, 2), description: text(6000, 20), logoAssetId: assetId, bannerAssetId: assetId,
}).strict();
export const applicantSchema = z.object({
  fullName: text(100, 2), headline: text(180).default(""), location: text(180).default(""),
  bio: text(4000).default(""), skills: skills.default([]), portfolio: optionalUrl,
  experience: text(4000).default(""), education: text(4000).default(""), avatarAssetId: assetId,
}).strict();
export const jobSchema = z.object({
  title: text(180, 3), location: text(180, 2), mode: z.enum(["Remote", "On-site", "Hybrid"]),
  employmentType: z.enum(["Full-time", "Part-time", "Contract"]), experienceLevel: z.enum(["Entry", "Mid", "Senior"]),
  skills, salaryMin: z.number().int().min(0).max(100000000).default(0), salaryMax: z.number().int().min(0).max(100000000).default(0),
  description: text(12000, 30), responsibilities: text(8000).default(""), requirements: text(8000).default(""),
  deadline: z.iso.date(), status: z.enum(["draft", "published", "closed"]),
}).strict().refine((job) => job.salaryMax >= job.salaryMin, { path: ["salaryMax"], message: "Maximum salary must be at least the minimum." });
const actionSchemas = {
  saveEmployerProfile: z.object({ action: z.literal("saveEmployerProfile"), profile: employerSchema, expectedVersion: version }).strict(),
  saveApplicantProfile: z.object({ action: z.literal("saveApplicantProfile"), profile: applicantSchema, resumeAssetId: assetId, expectedVersion: version }).strict(),
  saveJob: z.object({ action: z.literal("saveJob"), job: jobSchema, jobId: id.optional(), expectedVersion: version }).strict(),
  archiveJob: z.object({ action: z.literal("archiveJob"), jobId: id, expectedVersion: z.number().int().min(1) }).strict(),
  apply: z.object({ action: z.literal("apply"), jobId: id, resumeId: id, coverNote: text(2000).default("") }).strict(),
  reviewApplication: z.object({ action: z.literal("reviewApplication"), applicationId, status: z.enum(["under_review", "shortlisted", "selected", "rejected"]) }).strict(),
  withdrawApplication: z.object({ action: z.literal("withdrawApplication"), applicationId }).strict(),
  saveJobBookmark: z.object({ action: z.literal("saveJobBookmark"), jobId: id, saved: z.boolean() }).strict(),
};
export function validateCommand(data) {
  const schema = actionSchemas[data?.action];
  if (!schema) fail("invalid-argument", "Unknown jobs action.");
  const result = schema.safeParse(data);
  if (!result.success) fail("invalid-argument", result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).slice(0, 6).join("; "));
  return result.data;
}
export const normalizeSearch = (value) => String(value || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-IN");
function requireVersion(before, expected) {
  if (before && expected !== before.version) fail("aborted", "This record changed in another tab. Reload it before saving.");
  if (!before && expected !== undefined && expected !== 0) fail("aborted", "This record no longer exists. Reload before saving.");
}
function requireOwner(record, uid, message = "You do not have access to this record.") {
  if (!record || record.ownerId !== uid) fail("permission-denied", message);
}
function dateMillis(value) { return value?.toMillis?.() ?? new Date(value).getTime(); }
function imageAsset(snapshot, uid, kind, priorAssetId = "") {
  if (!snapshot) return "";
  const record = snapshot.data();
  requireOwner(record, uid, "Choose an image uploaded to your account.");
  if (record.kind !== kind || !record.url) fail("invalid-argument", "This upload cannot be used for that image.");
  return record.url;
}
function photoRefs(db, profile, fields) {
  return fields.filter(([field]) => profile[field]).map(([field, kind]) => ({ field, kind, ref: db.doc(`jobUploadAssets/${profile[field]}`) }));
}

/** All caller-controlled fields are parsed above, and all writes run in transactions. */
export async function executeJobsCommand({ db, uid, data, now = new Date(), newId = randomUUID }) {
  if (!uid) fail("unauthenticated", "Sign in to continue.");
  const command = validateCommand(data);
  const { action } = command;
  const txRun = (fn) => db.runTransaction(fn);
  if (action === "saveJobBookmark") {
    const ref = db.doc(`jobBookmarks/${uid}_${command.jobId}`);
    return txRun(async (tx) => {
      const job = (await tx.get(db.doc(`jobPosts/${command.jobId}`))).data();
      if (!command.saved) { tx.delete(ref); return { ok: true, id: ref.id }; }
      if (!job || job.status !== "published") fail("failed-precondition", "This job is no longer available to save.");
      tx.set(ref, { applicantId: uid, jobId: command.jobId, title: job.title, companyName: job.companyName, location: job.location, mode: job.mode, createdAt: now });
      return { ok: true, id: ref.id };
    });
  }
  if (action === "saveEmployerProfile") {
    const ref = db.doc(`jobEmployerProfiles/${uid}`);
    const images = photoRefs(db, command.profile, [["logoAssetId", "employerLogo"], ["bannerAssetId", "employerBanner"]]);
    return txRun(async (tx) => {
      const before = (await tx.get(ref)).data();
      const imageSnapshots = await Promise.all(images.map((image) => tx.get(image.ref)));
      requireVersion(before, command.expectedVersion);
      const urls = Object.fromEntries(images.map((image, index) => [image.field === "logoAssetId" ? "logoUrl" : "bannerUrl", imageAsset(imageSnapshots[index], uid, image.kind)]));
      const nextVersion = (before?.version || 0) + 1;
      tx.set(ref, { uid, ...command.profile, logoUrl: "", bannerUrl: "", ...urls, complete: true, version: nextVersion, createdAt: before?.createdAt || now, updatedAt: now });
      return { ok: true, id: uid, version: nextVersion };
    });
  }
  if (action === "saveApplicantProfile") {
    const ref = db.doc(`jobApplicantProfiles/${uid}`);
    const avatar = command.profile.avatarAssetId ? db.doc(`jobUploadAssets/${command.profile.avatarAssetId}`) : null;
    const resumeAsset = command.resumeAssetId ? db.doc(`jobUploadAssets/${command.resumeAssetId}`) : null;
    const resumeRef = resumeAsset ? db.doc(`jobResumes/${newId()}`) : null;
    return txRun(async (tx) => {
      const before = (await tx.get(ref)).data();
      const avatarSnap = avatar ? await tx.get(avatar) : null;
      const assetSnap = resumeAsset ? await tx.get(resumeAsset) : null;
      requireVersion(before, command.expectedVersion);
      const avatarUrl = imageAsset(avatarSnap, uid, "applicantAvatar");
      let resumeId = before?.resumeId || "";
      if (assetSnap) {
        const asset = assetSnap.data();
        requireOwner(asset, uid, "Choose a résumé uploaded to your account.");
        if (asset.kind !== "resume" || asset.contentType !== "application/pdf" || asset.size > 5 * 1024 * 1024)
          fail("invalid-argument", "Choose a valid PDF résumé up to 5 MB.");
        if (asset.boundTo) fail("already-exists", "This upload is already saved. Upload a new PDF to create another résumé version.");
        resumeId = resumeRef.id;
        tx.create(resumeRef, { ownerId: uid, assetId: command.resumeAssetId, fileKey: asset.key, fileName: asset.name, size: asset.size, contentType: "application/pdf", createdAt: now });
        tx.update(resumeAsset, { boundTo: resumeId });
      }
      const nextVersion = (before?.version || 0) + 1;
      tx.set(ref, { uid, ...command.profile, avatarUrl, resumeId, version: nextVersion, createdAt: before?.createdAt || now, updatedAt: now });
      return { ok: true, id: uid, version: nextVersion, resumeId };
    });
  }
  if (action === "saveJob") {
    const ref = db.doc(`jobPosts/${command.jobId || newId()}`);
    return txRun(async (tx) => {
      const before = (await tx.get(ref)).data();
      const employer = (await tx.get(db.doc(`jobEmployerProfiles/${uid}`))).data();
      if (!employer?.complete) fail("failed-precondition", "Complete your company profile before posting a job.");
      if (command.jobId) requireOwner(before, uid);
      requireVersion(before, command.expectedVersion);
      if (before?.status === "archived") fail("failed-precondition", "Archived jobs cannot be edited.");
      const closesAt = new Date(`${command.job.deadline}T23:59:59.999+05:30`);
      if (command.job.status === "published" && closesAt <= now) fail("failed-precondition", "Choose a future application deadline before publishing.");
      const nextVersion = (before?.version || 0) + 1;
      tx.set(ref, { ...command.job, ownerId: uid, companyName: employer.companyName, logoUrl: employer.logoUrl || "", titleSearch: normalizeSearch(command.job.title), locationSearch: normalizeSearch(command.job.location), closesAt, version: nextVersion, createdAt: before?.createdAt || now, updatedAt: now });
      return { ok: true, id: ref.id, version: nextVersion };
    });
  }
  if (action === "archiveJob") {
    const ref = db.doc(`jobPosts/${command.jobId}`);
    return txRun(async (tx) => {
      const before = (await tx.get(ref)).data();
      requireOwner(before, uid);
      requireVersion(before, command.expectedVersion);
      tx.update(ref, { status: "archived", version: before.version + 1, updatedAt: now });
      return { ok: true, id: ref.id, version: before.version + 1 };
    });
  }
  if (action === "apply") {
    const ref = db.doc(`jobApplications/${uid}_${command.jobId}`);
    return txRun(async (tx) => {
      const [prior, jobSnap, applicantSnap, resumeSnap] = await Promise.all([
        tx.get(ref), tx.get(db.doc(`jobPosts/${command.jobId}`)), tx.get(db.doc(`jobApplicantProfiles/${uid}`)), tx.get(db.doc(`jobResumes/${command.resumeId}`)),
      ]);
      const job = jobSnap.data(), applicant = applicantSnap.data(), resume = resumeSnap.data();
      if (prior.exists) fail("already-exists", "You have already applied to this job.");
      if (!job || job.status !== "published" || dateMillis(job.closesAt) <= now.getTime()) fail("failed-precondition", "This job is no longer accepting applications.");
      if (job.ownerId === uid) fail("failed-precondition", "You cannot apply to your own job.");
      if (!applicant?.fullName || !applicant.headline || !applicant.location || !applicant.skills?.length)
        fail("failed-precondition", "Complete your applicant profile before applying.");
      requireOwner(resume, uid, "Choose one of your saved résumés.");
      tx.create(ref, { applicantId: uid, employerId: job.ownerId, jobId: command.jobId, jobTitle: job.title, companyName: job.companyName, applicantName: applicant.fullName, headline: applicant.headline, location: applicant.location, skills: applicant.skills, resumeId: command.resumeId, coverNote: command.coverNote, status: "submitted", createdAt: now, updatedAt: now });
      return { ok: true, id: ref.id };
    });
  }
  if (action === "reviewApplication" || action === "withdrawApplication") {
    const ref = db.doc(`jobApplications/${command.applicationId}`);
    return txRun(async (tx) => {
      const before = (await tx.get(ref)).data();
      if (!before) fail("not-found", "This application was not found.");
      if (action === "reviewApplication") {
        if (before.employerId !== uid) fail("permission-denied", "You cannot review this application.");
        if (before.status === "withdrawn") fail("failed-precondition", "The applicant withdrew this application.");
        tx.update(ref, { status: command.status, updatedAt: now });
      } else {
        if (before.applicantId !== uid) fail("permission-denied", "You cannot withdraw this application.");
        if (!["submitted", "under_review"].includes(before.status)) fail("failed-precondition", "Only submitted or under-review applications can be withdrawn.");
        tx.update(ref, { status: "withdrawn", updatedAt: now });
      }
      return { ok: true, id: ref.id };
    });
  }
  fail("invalid-argument", "Unknown jobs action.");
}

export async function authorizeResumeDownload({ db, uid, resumeId, applicationId: requestedApplicationId }) {
  if (!uid) fail("unauthenticated", "Sign in to view a résumé.");
  if (!id.safeParse(resumeId).success || (requestedApplicationId && !applicationId.safeParse(requestedApplicationId).success)) fail("invalid-argument", "Choose a valid résumé.");
  const resume = (await db.doc(`jobResumes/${resumeId}`).get()).data();
  if (!resume) fail("not-found", "This résumé is no longer available.");
  if (resume.ownerId === uid) return resume.fileKey;
  if (!requestedApplicationId) fail("permission-denied", "You cannot view this résumé.");
  const application = (await db.doc(`jobApplications/${requestedApplicationId}`).get()).data();
  if (!application || application.employerId !== uid || application.resumeId !== resumeId || application.status === "withdrawn") fail("permission-denied", "You cannot view this résumé.");
  return resume.fileKey;
}
