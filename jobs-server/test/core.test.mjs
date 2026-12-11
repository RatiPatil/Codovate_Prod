import { test } from "node:test";
import assert from "node:assert/strict";
import { authorizeResumeDownload, executeJobsCommand, validateCommand, validateResumeDownloadRequest } from "../src/core.mjs";

const now = new Date("2026-12-10T12:00:00Z");
const employer = { companyName: "Codovate Labs", headline: "Student opportunities", website: "https://codovate.in", location: "Pune", description: "We build useful student career products." };
const applicant = { fullName: "Student Patil", headline: "Frontend developer", location: "Pune", skills: ["React"], bio: "", portfolio: "", education: "MCA", experience: "Projects" };
const job = { title: "Frontend developer", location: "Pune", mode: "Hybrid", employmentType: "Full-time", experienceLevel: "Entry", skills: ["React"], salaryMin: 0, salaryMax: 0, description: "Build accessible interfaces for our student platform.", responsibilities: "Build and review interfaces.", requirements: "React fundamentals", deadline: "2027-01-31", status: "published" };
class FakeDb {
  records = new Map();
  queue = Promise.resolve();
  doc(path) {
    return { path, id: path.split("/").at(-1), get: async () => this.snapshot(path) };
  }
  snapshot(path) { const data = this.records.get(path); return { exists: data !== undefined, data: () => data === undefined ? undefined : structuredClone(data) }; }
  runTransaction(fn) {
    const run = async () => {
      const writes = [];
      const tx = {
        get: async (ref) => this.snapshot(ref.path),
        set: (ref, value) => writes.push(["set", ref.path, value]),
        create: (ref, value) => { if (this.records.has(ref.path)) throw new Error("exists"); writes.push(["set", ref.path, value]); },
        update: (ref, value) => { if (!this.records.has(ref.path)) throw new Error("missing"); writes.push(["update", ref.path, value]); },
        delete: (ref) => writes.push(["delete", ref.path]),
      };
      const result = await fn(tx);
      for (const [kind, path, value] of writes) {
        if (kind === "delete") this.records.delete(path);
        else this.records.set(path, kind === "update" ? { ...this.records.get(path), ...structuredClone(value) } : structuredClone(value));
      }
      return result;
    };
    const result = this.queue.then(run); this.queue = result.catch(() => {}); return result;
  }
}
function fixture() {
  const db = new FakeDb(); let count = 0;
  return { db, run: (uid, data) => executeJobsCommand({ db, uid, data, now, newId: () => `record-${++count}` }) };
}
async function setup() {
  const f = fixture();
  await f.run("employer", { action: "saveEmployerProfile", profile: employer });
  const post = await f.run("employer", { action: "saveJob", job });
  f.db.records.set("jobUploadAssets/resume-file", { ownerId: "student", kind: "resume", key: "private-file-key", name: "resume.pdf", contentType: "application/pdf", size: 500 });
  const profile = await f.run("student", { action: "saveApplicantProfile", profile: applicant, resumeAssetId: "resume-file" });
  return { ...f, jobId: post.id, resumeId: profile.resumeId };
}
const errorCode = (code) => (error) => error.code === code;

test("strict validation rejects ownership mass assignment and unsafe links", () => {
  assert.throws(() => validateCommand({ action: "saveJob", job: { ...job, ownerId: "someone-else" } }), errorCode("invalid-argument"));
  assert.throws(() => validateCommand({ action: "saveEmployerProfile", profile: { ...employer, website: "javascript:alert(1)" } }), errorCode("invalid-argument"));
  assert.throws(() => validateCommand({ action: "saveJob", job: { ...job, salaryMin: 20, salaryMax: 10 } }), errorCode("invalid-argument"));
});
test("job publication requires own complete employer profile and normalizes search", async () => {
  const f = fixture();
  await assert.rejects(f.run("student", { action: "saveJob", job }), errorCode("failed-precondition"));
  await f.run("employer", { action: "saveEmployerProfile", profile: employer });
  const result = await f.run("employer", { action: "saveJob", job: { ...job, title: "  FRONTEND Developer " } });
  const record = f.db.records.get(`jobPosts/${result.id}`);
  assert.equal(record.ownerId, "employer"); assert.equal(record.titleSearch, "frontend developer"); assert.equal(record.locationSearch, "pune");
  assert.equal(record.closesAt.toISOString(), "2027-01-31T18:29:59.999Z");
});
test("job edits enforce owner and optimistic version while preserving creation time", async () => {
  const f = await setup();
  await f.run("intruder", { action: "saveEmployerProfile", profile: employer });
  await assert.rejects(f.run("intruder", { action: "saveJob", jobId: f.jobId, expectedVersion: 1, job }), errorCode("permission-denied"));
  await assert.rejects(f.run("employer", { action: "saveJob", jobId: f.jobId, expectedVersion: 0, job }), errorCode("aborted"));
  await f.run("employer", { action: "saveJob", jobId: f.jobId, expectedVersion: 1, job: { ...job, title: "Updated frontend developer" } });
  assert.equal(f.db.records.get(`jobPosts/${f.jobId}`).version, 2);
  assert.deepEqual(f.db.records.get(`jobPosts/${f.jobId}`).createdAt, now);
});
test("profile, new immutable resume and upload binding commit together", async () => {
  const f = await setup();
  assert.equal(f.db.records.get("jobApplicantProfiles/student").resumeId, f.resumeId);
  assert.equal(f.db.records.get(`jobResumes/${f.resumeId}`).fileKey, "private-file-key");
  assert.equal(f.db.records.get("jobUploadAssets/resume-file").boundTo, f.resumeId);
  const count = f.db.records.size;
  await assert.rejects(f.run("intruder", { action: "saveApplicantProfile", profile: applicant, resumeAssetId: "resume-file" }), errorCode("permission-denied"));
  assert.equal(f.db.records.size, count);
  assert.equal(f.db.records.has("jobApplicantProfiles/intruder"), false);
});
test("a saved resume cannot be rebound or modified by uploading a replacement", async () => {
  const f = await setup();
  await assert.rejects(f.run("student", { action: "saveApplicantProfile", profile: applicant, expectedVersion: 1, resumeAssetId: "resume-file" }), errorCode("already-exists"));
  f.db.records.set("jobUploadAssets/replacement", { ownerId: "student", kind: "resume", key: "new-private-key", name: "new.pdf", contentType: "application/pdf", size: 600 });
  const next = await f.run("student", { action: "saveApplicantProfile", profile: applicant, expectedVersion: 1, resumeAssetId: "replacement" });
  assert.notEqual(next.resumeId, f.resumeId);
  assert.equal(f.db.records.get(`jobResumes/${f.resumeId}`).fileKey, "private-file-key");
});
test("concurrent apply attempts create a single deterministic application", async () => {
  const f = await setup();
  const results = await Promise.allSettled([1, 2].map(() => f.run("student", { action: "apply", jobId: f.jobId, resumeId: f.resumeId, coverNote: "Interested" })));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(results.filter((r) => r.status === "rejected" && r.reason.code === "already-exists").length, 1);
  assert.equal([...f.db.records.keys()].filter((key) => key.startsWith("jobApplications/")).length, 1);
});
test("application requires owned resume, active job and complete profile", async () => {
  const f = await setup();
  f.db.records.set("jobResumes/foreign", { ownerId: "other", fileKey: "other-private-key" });
  await assert.rejects(f.run("student", { action: "apply", jobId: f.jobId, resumeId: "foreign" }), errorCode("permission-denied"));
  f.db.records.get(`jobPosts/${f.jobId}`).closesAt = new Date("2020-01-01");
  await assert.rejects(f.run("student", { action: "apply", jobId: f.jobId, resumeId: f.resumeId }), errorCode("failed-precondition"));
});
test("only the associated employer can review, and archiving preserves application history", async () => {
  const f = await setup();
  const application = await f.run("student", { action: "apply", jobId: f.jobId, resumeId: f.resumeId });
  await assert.rejects(f.run("intruder", { action: "reviewApplication", applicationId: application.id, status: "selected" }), errorCode("permission-denied"));
  await f.run("employer", { action: "reviewApplication", applicationId: application.id, status: "shortlisted" });
  await f.run("employer", { action: "archiveJob", jobId: f.jobId, expectedVersion: 1 });
  assert.equal(f.db.records.get(`jobApplications/${application.id}`).status, "shortlisted");
  assert.equal(f.db.records.get(`jobApplications/${application.id}`).resumeId, f.resumeId);
  assert.equal(f.db.records.get(`jobPosts/${f.jobId}`).status, "archived");
});
test("resume signing checks owner or exact application association and withdrawal", async () => {
  const f = await setup();
  const application = await f.run("student", { action: "apply", jobId: f.jobId, resumeId: f.resumeId });
  assert.equal(await authorizeResumeDownload({ db: f.db, uid: "student", resumeId: f.resumeId }), "private-file-key");
  assert.equal(await authorizeResumeDownload({ db: f.db, uid: "employer", resumeId: f.resumeId, applicationId: application.id }), "private-file-key");
  await assert.rejects(authorizeResumeDownload({ db: f.db, uid: "other", resumeId: f.resumeId, applicationId: application.id }), errorCode("permission-denied"));
  f.db.records.set("jobResumes/unrelated", { ownerId: "student", fileKey: "unrelated" });
  await assert.rejects(authorizeResumeDownload({ db: f.db, uid: "employer", resumeId: "unrelated", applicationId: application.id }), errorCode("permission-denied"));
  await f.run("student", { action: "withdrawApplication", applicationId: application.id });
  await assert.rejects(authorizeResumeDownload({ db: f.db, uid: "employer", resumeId: f.resumeId, applicationId: application.id }), errorCode("permission-denied"));
  await assert.rejects(f.run("employer", { action: "reviewApplication", applicationId: application.id, status: "selected" }), errorCode("failed-precondition"));
});
test("images must originate from the account and route being edited", async () => {
  const f = fixture();
  f.db.records.set("jobUploadAssets/image", { ownerId: "other", kind: "employerLogo", url: "https://example.com/img.png" });
  await assert.rejects(f.run("employer", { action: "saveEmployerProfile", profile: { ...employer, logoAssetId: "image" } }), errorCode("permission-denied"));
  f.db.records.get("jobUploadAssets/image").ownerId = "employer";
  f.db.records.get("jobUploadAssets/image").kind = "applicantAvatar";
  await assert.rejects(f.run("employer", { action: "saveEmployerProfile", profile: { ...employer, logoAssetId: "image" } }), errorCode("invalid-argument"));
});
test("UploadThing asset keys with extensions are accepted without permitting document paths", async () => {
  const f = fixture();
  f.db.records.set("jobUploadAssets/avatar.photo.png", { ownerId: "student", kind: "applicantAvatar", url: "https://example.com/avatar.png" });
  await f.run("student", { action: "saveApplicantProfile", profile: { ...applicant, avatarAssetId: "avatar.photo.png" } });
  assert.equal(f.db.records.get("jobApplicantProfiles/student").avatarUrl, "https://example.com/avatar.png");
  assert.throws(() => validateCommand({ action: "saveApplicantProfile", profile: { ...applicant, avatarAssetId: "other/path.png" } }), errorCode("invalid-argument"));
});
test("bookmarks are private deterministic snapshots and removable after archival", async () => {
  const f = await setup();
  await f.run("student", { action: "saveJobBookmark", jobId: f.jobId, saved: true });
  assert.equal(f.db.records.get(`jobBookmarks/student_${f.jobId}`).applicantId, "student");
  await f.run("employer", { action: "archiveJob", jobId: f.jobId, expectedVersion: 1 });
  await f.run("student", { action: "saveJobBookmark", jobId: f.jobId, saved: false });
  assert.equal(f.db.records.has(`jobBookmarks/student_${f.jobId}`), false);
});

function platformFixture() {
  const f = fixture();
  f.db.records.set("users/student", { name: "STUDENT PATIL", college: "SVERI", teammateCard: { photoUrl: "https://legacy.example/avatar.png", achievements: ["Research"], passions: ["Open Source"] } });
  f.db.records.set("jobUploadAssets/profile-photo.png", { ownerId: "student", kind: "profileAvatar", url: "https://images.example/photo.png" });
  f.db.records.set("jobUploadAssets/profile-banner.png", { ownerId: "student", kind: "profileBanner", url: "https://images.example/banner.png" });
  f.db.records.set("jobUploadAssets/platform-resume.pdf", { ownerId: "student", kind: "resume", key: "private-platform-file.pdf", name: "platform.pdf", contentType: "application/pdf", size: 600 });
  return f;
}
test("main profile banner-only edits preserve a legacy photo and all other private fields", async () => {
  const f = platformFixture();
  const result = await f.run("student", { action: "saveProfileMedia", bannerAssetId: "profile-banner.png", expectedMediaVersion: 0 });
  const user = f.db.records.get("users/student");
  assert.equal(result.photoUrl, "https://legacy.example/avatar.png");
  assert.equal(user.teammateCard.photoUrl, "https://legacy.example/avatar.png");
  assert.deepEqual(user.teammateCard.achievements, ["Research"]);
  assert.equal(user.bannerUrl, "https://images.example/banner.png");
  assert.equal(user.name, "STUDENT PATIL");
  assert.equal(user.mediaVersion, 1);
  assert.equal(f.db.records.has("memberProfiles/student"), false);
  await assert.rejects(f.run("student", { action: "saveProfileMedia", bannerAssetId: "", expectedMediaVersion: 0 }), errorCode("aborted"));
});
test("main profile photo syncing honors sharing, opt-out and existing public records", async () => {
  const f = platformFixture();
  f.db.records.get("users/student").discoveryEnabled = false;
  f.db.records.set("discoveryPreferences/student", { shareDetails: true, discoverable: true, details: { photoUrl: "old", passions: ["Research"] } });
  f.db.records.set("memberProfiles/student", { name: "STUDENT PATIL", details: { photoUrl: "old", achievements: ["Research"] } });
  await f.run("student", { action: "saveProfileMedia", photoAssetId: "profile-photo.png" });
  assert.equal(f.db.records.get("discoveryPreferences/student").details.photoUrl, "https://images.example/photo.png");
  assert.equal(f.db.records.get("memberProfiles/student").details.photoUrl, "https://images.example/photo.png");
  assert.deepEqual(f.db.records.get("memberProfiles/student").details.achievements, ["Research"]);
  f.db.records.get("discoveryPreferences/student").discoverable = false;
  await f.run("student", { action: "saveProfileMedia", photoAssetId: "", expectedMediaVersion: 1 });
  assert.equal(f.db.records.get("users/student").teammateCard.photoUrl, "");
  assert.equal(f.db.records.get("memberProfiles/student").details.photoUrl, "https://images.example/photo.png");
});
test("main profile never creates public discovery documents or changes hidden details", async () => {
  const f = platformFixture();
  f.db.records.set("discoveryPreferences/student", { shareDetails: false, details: { photoUrl: "private-choice" } });
  await f.run("student", { action: "saveProfileMedia", photoAssetId: "profile-photo.png" });
  assert.equal(f.db.records.get("discoveryPreferences/student").details.photoUrl, "private-choice");
  assert.equal(f.db.records.has("memberProfiles/student"), false);
  f.db.records.get("jobUploadAssets/profile-photo.png").ownerId = "other";
  await assert.rejects(f.run("student", { action: "saveProfileMedia", photoAssetId: "profile-photo.png", expectedMediaVersion: 1 }), errorCode("permission-denied"));
  assert.throws(() => validateCommand({ action: "saveProfileMedia", expectedMediaVersion: 1 }), errorCode("invalid-argument"));
});
test("platform PDF saving binds one private immutable version without URLs", async () => {
  const f = platformFixture();
  const result = await f.run("student", { action: "savePlatformResume", resumeAssetId: "platform-resume.pdf", expectedResumeVersion: 0 });
  const user = f.db.records.get("users/student");
  assert.equal(user.resumeProvider, "uploadthing");
  assert.equal(user.resumeUrl, ""); assert.equal(user.resumePath, "");
  assert.equal(user.resumeId, result.resumeId);
  assert.equal(f.db.records.get(`jobResumes/${result.resumeId}`).fileKey, "private-platform-file.pdf");
  assert.equal(f.db.records.get("jobUploadAssets/platform-resume.pdf").boundTo, result.resumeId);
  assert.equal(user.name, "STUDENT PATIL");
  await assert.rejects(f.run("student", { action: "savePlatformResume", resumeUrl: "https://example.com/resume.pdf", expectedResumeVersion: 0 }), errorCode("aborted"));
  await f.run("student", { action: "savePlatformResume", resumeUrl: "https://example.com/resume.pdf", expectedResumeVersion: 1 });
  assert.equal(f.db.records.get("users/student").resumeId, "");
  assert.equal(f.db.records.get(`jobResumes/${result.resumeId}`).fileKey, "private-platform-file.pdf");
});
test("platform resume validation rejects foreign uploads and ambiguous PDF/link saves", async () => {
  const f = platformFixture();
  f.db.records.get("jobUploadAssets/platform-resume.pdf").ownerId = "other";
  const count = f.db.records.size;
  await assert.rejects(f.run("student", { action: "savePlatformResume", resumeAssetId: "platform-resume.pdf" }), errorCode("permission-denied"));
  assert.equal(f.db.records.size, count);
  assert.throws(() => validateCommand({ action: "savePlatformResume", resumeAssetId: "platform-resume.pdf", resumeUrl: "https://example.com/resume.pdf" }), errorCode("invalid-argument"));
  assert.throws(() => validateCommand({ action: "savePlatformResume", resumeUrl: "javascript:alert(1)" }), errorCode("invalid-argument"));
});
test("legacy opportunity applications snapshot only the current owned private resume", async () => {
  const f = platformFixture();
  const saved = await f.run("student", { action: "savePlatformResume", resumeAssetId: "platform-resume.pdf" });
  f.db.records.set("opportunities/platform-job", { title: "Student developer", organization: "Company", status: "published", closesAt: new Date("2027-01-31") });
  const application = await f.run("student", { action: "applyPlatformOpportunity", opportunityId: "platform-job", coverNote: "Interested" });
  const snapshot = f.db.records.get(`applications/${application.id}`);
  assert.equal(snapshot.resumeId, saved.resumeId); assert.equal(snapshot.resumeProvider, "uploadthing");
  assert.equal(snapshot.resumeUrl, ""); assert.equal(snapshot.resumePath, "");
  assert.equal(snapshot.studentName, "STUDENT PATIL"); assert.equal(snapshot.college, "SVERI");
  await assert.rejects(f.run("student", { action: "applyPlatformOpportunity", opportunityId: "platform-job" }), errorCode("already-exists"));
  await f.run("student", { action: "savePlatformResume", resumeUrl: "https://example.com/new-resume.pdf", expectedResumeVersion: 1 });
  assert.equal(f.db.records.get(`applications/${application.id}`).resumeId, saved.resumeId);
  await assert.rejects(f.run("student", { action: "applyPlatformOpportunity", opportunityId: "official-external-link" }), errorCode("failed-precondition"));
});
test("platform resume downloads require trusted admin status AND exact application association", async () => {
  const f = platformFixture();
  const saved = await f.run("student", { action: "savePlatformResume", resumeAssetId: "platform-resume.pdf" });
  f.db.records.set("applications/student_platform-job", { studentId: "student", resumeId: saved.resumeId, resumeProvider: "uploadthing" });
  const request = { db: f.db, uid: "reviewer", resumeId: saved.resumeId, applicationId: "student_platform-job", applicationSource: "platform" };
  await assert.rejects(authorizeResumeDownload(request), errorCode("permission-denied"));
  assert.equal(await authorizeResumeDownload({ ...request, isPlatformAdmin: true }), "private-platform-file.pdf");
  await assert.rejects(authorizeResumeDownload({ ...request, isPlatformAdmin: true, applicationId: "someone-else" }), errorCode("permission-denied"));
  await assert.rejects(authorizeResumeDownload({ ...request, isPlatformAdmin: true, applicationSource: "jobs" }), errorCode("permission-denied"));
  assert.equal(await authorizeResumeDownload({ db: f.db, uid: "student", resumeId: saved.resumeId }), "private-platform-file.pdf");
  assert.throws(() => validateResumeDownloadRequest({ resumeId: saved.resumeId, applicationSource: "platform", isPlatformAdmin: true }), errorCode("invalid-argument"));
});

test("malformed HTTPS URLs are validation errors instead of uncaught URL exceptions", () => {
  assert.throws(() => validateCommand({ action: "saveEmployerProfile", profile: { ...employer, website: "https://" } }), errorCode("invalid-argument"));
  assert.throws(() => validateCommand({ action: "saveApplicantProfile", profile: { ...applicant, portfolio: "https://" } }), errorCode("invalid-argument"));
});
