import { test } from "node:test";
import assert from "node:assert/strict";
import { validateDocument } from "./validate-schema.mjs";
const now = "2026-12-10T10:00:00Z";
const times = { createdAt: now, updatedAt: now };
const employer = {
  uid: "employer", companyName: "Test Company", headline: "Build useful tools", website: "https://company.example",
  location: "Pune", description: "A test fixture company.", logoAssetId: "", bannerAssetId: "", logoUrl: "", bannerUrl: "",
  complete: true, version: 1, ...times,
};
const applicant = {
  uid: "alice", fullName: "ALICE STUDENT", headline: "Frontend developer", location: "Pune", bio: "",
  skills: ["React"], portfolio: "", experience: "", education: "Computer Science", avatarAssetId: "", avatarUrl: "", resumeId: "resume-one", version: 1, ...times,
};
const job = {
  ownerId: "employer", companyName: "Test Company", logoUrl: "", title: "Frontend Developer", titleSearch: "frontend developer", location: "Pune", locationSearch: "pune",
  mode: "Remote", employmentType: "Full-time", experienceLevel: "Entry", skills: ["React"], salaryMin: 0, salaryMax: 0,
  description: "Build accessible interfaces and collaborate with the product team.", responsibilities: "Build interfaces", requirements: "React basics", deadline: "2027-01-20", closesAt: "2027-01-20T23:59:59Z", status: "published", version: 1, ...times,
};
const application = {
  applicantId: "alice", employerId: "employer", jobId: "job-one", jobTitle: "Frontend Developer", companyName: "Test Company", applicantName: "ALICE STUDENT",
  headline: "Frontend developer", location: "Pune", skills: ["React"], resumeId: "resume-one", coverNote: "I enjoy building accessible tools.", status: "submitted", ...times,
};
const asset = { ownerId: "alice", kind: "resume", key: "private-key", name: "resume.pdf", size: 1234, contentType: "application/pdf", createdAt: now };
const resume = { ownerId: "alice", assetId: "private-key", fileKey: "private-key", fileName: "resume.pdf", size: 1234, contentType: "application/pdf", createdAt: now };
const valid = (collection, data) => validateDocument(collection, "fixture", data).valid;
test("jobs schemas accept complete backend projections", () => {
  for (const [collection, row] of [
    ["jobEmployerProfiles", employer], ["jobApplicantProfiles", applicant], ["jobPosts", job], ["jobApplications", application], ["jobResumes", resume], ["jobUploadAssets", asset],
    ["jobBookmarks", { applicantId: "alice", jobId: "job-one", title: "Frontend Developer", companyName: "Test Company", location: "Pune", mode: "Remote", createdAt: now }],
    ["jobRateLimits", { windowStart: 1234, count: 1, updatedAt: now }],
  ]) assert.equal(valid(collection, row), true, collection);
});
test("public job projections reject private contacts, uploaded PDF URLs and invalid state", () => {
  for (const patch of [{ email: "private@example.com" }, { resumeUrl: "https://files.example/resume.pdf" }, { status: "deleted" }, { version: 0 }, { closesAt: "tomorrow" }, { deadline: "soon" }, { skills: ["React", "React"] }])
    assert.equal(valid("jobPosts", { ...job, ...patch }), false, JSON.stringify(patch));
});
test("PDF metadata stays private and does not store directly downloadable URLs", () => {
  assert.equal(valid("jobUploadAssets", { ...asset, url: "https://files.example/resume.pdf" }), false);
  assert.equal(valid("jobResumes", { ...resume, url: "https://files.example/resume.pdf" }), false);
  assert.equal(valid("jobResumes", { ...resume, contentType: "text/html" }), false);
  assert.equal(valid("jobUploadAssets", { ...asset, kind: "employerLogo", contentType: "image/png" }), false);
  assert.equal(valid("jobUploadAssets", { ...asset, kind: "employerLogo", contentType: "image/png", url: "https://files.example/logo.png" }), true);
});
test("profiles and applications bound untrusted text and reject additional identity fields", () => {
  assert.equal(valid("jobApplicantProfiles", { ...applicant, fullName: "x".repeat(101) }), false);
  assert.equal(valid("jobApplicantProfiles", { ...applicant, admin: true }), false);
  assert.equal(valid("jobEmployerProfiles", { ...employer, website: "javascript:alert(1)" }), false);
  assert.equal(valid("jobApplications", { ...application, status: "published" }), false);
  assert.equal(valid("jobApplications", { ...application, coverNote: "x".repeat(2001) }), false);
  assert.equal(valid("jobApplications", { ...application, resumeUrl: "https://files.example/other.pdf" }), false);
});
test("actual server writes conform to the Firestore document contracts", async () => {
  const { executeJobsCommand } = await import("../jobs-server/src/core.mjs");
  const records = new Map();
  const db = {
    doc(path) { return { path, id: path.split("/").at(-1) }; },
    async runTransaction(fn) {
      const writes = [];
      const result = await fn({
        get: async (ref) => ({ exists: records.has(ref.path), data: () => records.get(ref.path) }),
        set: (ref, row) => writes.push([ref.path, row]),
        create: (ref, row) => writes.push([ref.path, row]),
        update: (ref, patch) => writes.push([ref.path, { ...records.get(ref.path), ...patch }]),
        delete: (ref) => writes.push([ref.path, null]),
      });
      for (const [path, row] of writes) if (row) records.set(path, row); else records.delete(path);
      return result;
    },
  };
  let serial = 0;
  const execute = (uid, data) => executeJobsCommand({ db, uid, data, now: new Date(now), newId: () => `server-${++serial}` });
  await execute("employer", { action: "saveEmployerProfile", profile: { companyName: "Test Company", headline: "Build useful tools", website: "https://company.example", location: "Pune", description: "We build useful tools for students." } });
  const post = await execute("employer", { action: "saveJob", job: { title: "Frontend Developer", location: "Pune", mode: "Remote", employmentType: "Full-time", experienceLevel: "Entry", skills: ["React"], salaryMin: 0, salaryMax: 0, description: "Build accessible interfaces and collaborate with the product team.", responsibilities: "Build interfaces", requirements: "React basics", deadline: "2027-01-20", status: "published" } });
  records.set("jobUploadAssets/private-key", { ...asset, createdAt: new Date(now) });
  const saved = await execute("alice", { action: "saveApplicantProfile", resumeAssetId: "private-key", profile: { fullName: "ALICE STUDENT", headline: "Frontend developer", location: "Pune", skills: ["React"], education: "Computer Science" } });
  await execute("alice", { action: "apply", jobId: post.id, resumeId: saved.resumeId, coverNote: "I enjoy building accessible tools." });
  await execute("alice", { action: "saveJobBookmark", jobId: post.id, saved: true });
  for (const [path, row] of records) {
    const [collection, id] = path.split("/");
    const normalized = JSON.parse(JSON.stringify(row));
    const checked = validateDocument(collection, id, normalized);
    assert.equal(checked.valid, true, `${collection}: ${JSON.stringify(checked.errors)}`);
  }
});
