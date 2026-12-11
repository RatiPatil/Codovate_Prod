import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validateDocument } from "./validate-schema.mjs";
const examples = JSON.parse(await readFile(new URL("../database/examples.json", import.meta.url), "utf8"));
const user = examples.users[0];
const application = examples.applications[0];
const photoUrl = "https://test-app.ufs.sh/f/profile-photo.png";
const asset = { ownerId: user.id, kind: "profileAvatar", key: "profile-photo.png", name: "photo.png", size: 1234, contentType: "image/png", url: photoUrl, createdAt: "2026-12-10T10:00:00Z" };
const valid = (collection, id, row) => validateDocument(collection, id, row).valid;
test("main user schemas accept uploaded media and private résumé metadata", () => {
  const profile = { ...user.data, photoAssetId: asset.key, photoUrl, bannerAssetId: "", bannerUrl: "", mediaVersion: 1, resumeId: "resume-one", resumeProvider: "uploadthing", resumeVersion: 1, resumePath: "", resumeUrl: "", teammateCard: { photoUrl, achievements: [], passions: ["Open Source"] } };
  assert.equal(valid("users", user.id, profile), true);
  assert.equal(valid("jobUploadAssets", asset.key, asset), true);
  assert.equal(valid("jobUploadAssets", "banner", { ...asset, kind: "profileBanner" }), true);
  assert.equal(valid("users", user.id, { ...profile, resumeProvider: "link", resumeId: "", resumeUrl: "https://portfolio.example/resume.pdf" }), true);
  for (const patch of [{ mediaVersion: 0 }, { resumeVersion: -1 }, { photoUrl: "javascript:alert(1)" }, { resumeProvider: "unknown" }, { resumeId: "" }, { resumeUrl: "https://public.example/private.pdf" }])
    assert.equal(valid("users", user.id, { ...profile, ...patch }), false, JSON.stringify(patch));
});
test("legacy applications can reference private immutable résumés without a public URL", () => {
  const row = { ...application.data, resumePath: "", resumeUrl: "", resumeId: "resume-one", resumeProvider: "uploadthing" };
  assert.equal(valid("applications", application.id, row), true);
  for (const patch of [{ resumeId: "" }, { resumeUrl: "https://public.example/private.pdf" }, { resumeProvider: "unknown" }])
    assert.equal(valid("applications", application.id, { ...row, ...patch }), false);
});
test("actual platform media and résumé server writes match document schemas", async () => {
  const { executeJobsCommand } = await import("../jobs-server/src/core.mjs");
  const now = new Date("2026-12-10T10:00:00Z");
  const records = new Map([[`users/${user.id}`, structuredClone(user.data)], ["jobUploadAssets/profile-photo.png", { ...asset, createdAt: now }], ["jobUploadAssets/main-resume.pdf", { ownerId: user.id, kind: "resume", key: "main-resume.pdf", name: "resume.pdf", size: 1234, contentType: "application/pdf", createdAt: now }]]);
  const listing = examples.opportunities[0];
  records.set(`opportunities/${listing.id}`, { ...listing.data, deadline: "2027-01-31T00:00:00.000Z", closesAt: new Date("2027-01-31T00:00:00.000Z"), status: "published" });
  const db = {
    doc(path) { return { path, id: path.split("/").at(-1) }; },
    async runTransaction(fn) {
      const writes = [];
      const result = await fn({
        get: async (ref) => ({ exists: records.has(ref.path), data: () => records.get(ref.path) }),
        set: (ref, row) => writes.push([ref.path, row]),
        create: (ref, row) => writes.push([ref.path, row]),
        update: (ref, patch) => writes.push([ref.path, { ...records.get(ref.path), ...patch }]),
      });
      for (const [path, row] of writes) records.set(path, row);
      return result;
    },
  };
  const execute = (data) => executeJobsCommand({ db, uid: user.id, data, now, newId: () => "main-resume-version" });
  await execute({ action: "saveProfileMedia", photoAssetId: asset.key, bannerAssetId: "", expectedMediaVersion: 0 });
  await execute({ action: "savePlatformResume", resumeAssetId: "main-resume.pdf", expectedResumeVersion: 0 });
  await execute({ action: "applyPlatformOpportunity", opportunityId: listing.id, coverNote: "Please review my application." });
  for (const [path, row] of records) {
    const [collection, id] = path.split("/");
    const checked = validateDocument(collection, id, JSON.parse(JSON.stringify(row)));
    assert.equal(checked.valid, true, `${path}: ${JSON.stringify(checked.errors)}`);
  }
});
