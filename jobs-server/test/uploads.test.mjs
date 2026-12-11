import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { validateUploadFiles, makeUploadsApp } from "../src/uploads.mjs";

test("PDF and image routes enforce MIME, count and size limits", () => {
  assert.doesNotThrow(() => validateUploadFiles("resume", [{ type: "application/pdf", size: 500 }]));
  assert.throws(() => validateUploadFiles("resume", [{ type: "text/html", size: 500 }]), /Only PDF/);
  assert.throws(() => validateUploadFiles("resume", [{ type: "application/pdf", size: 6 * 1024 * 1024 }]), /5 MB/);
  assert.throws(() => validateUploadFiles("employerLogo", [{ type: "image/svg+xml", size: 500 }]), /JPEG, PNG or WebP/);
  assert.throws(() => validateUploadFiles("applicantAvatar", []), /one file/);
  assert.throws(() => validateUploadFiles("employerBanner", [{ type: "image/png", size: -1 }]), /4 MB/);
});

const apiKey = "sk_synthetic_test_secret_not_a_real_uploadthing_key";
const token = Buffer.from(JSON.stringify({ apiKey, appId: "synthetic-test-app", regions: ["bom1"] })).toString("base64");
async function adapterFixture(t) {
  const writes = new Map();
  const db = { doc: (path) => ({ path }), runTransaction: async (fn) => fn({
    get: async (ref) => ({ data: () => writes.get(ref.path) }),
    create: (ref, data) => writes.set(ref.path, data),
  }) };
  let vendorFetches = 0;
  const app = makeUploadsApp({ token, db, verifyToken: async () => ({ uid: "student" }), rateLimit: async () => {},
    callbackUrl: "https://example.com/api/jobs-uploads", fetcher: async (url) => {
      vendorFetches++;
      if (String(url).includes("callback-result")) return Response.json({ ok: true });
      return new Response("%PDF-synthetic-resume", { status: 206 });
    },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { url: `http://127.0.0.1:${server.address().port}/api/jobs-uploads`, writes, fetched: () => vendorFetches };
}
function callbackBody() {
  return {
    status: "uploaded", origin: "https://synthetic.example", metadata: { uid: "student", kind: "resume" },
    file: { name: "resume.pdf", size: 200, type: "application/pdf", customId: null, key: "synthetic-resume.pdf", url: "https://example.com/private", appUrl: "https://example.com/private", ufsUrl: "https://example.com/private", fileHash: "synthetic-hash" },
  };
}
test("Express UploadThing adapter publishes private PDF and public image route policies", async (t) => {
  const f = await adapterFixture(t);
  const response = await fetch(f.url);
  assert.equal(response.status, 200);
  const routes = await response.json();
  const resume = routes.find((route) => route.slug === "resume");
  assert.equal(resume.config.pdf.acl, "private");
  assert.equal(resume.config.pdf.contentDisposition, "attachment");
  assert.equal(resume.config.pdf.maxFileSize, "5MB");
  for (const slug of ["profileAvatar", "profileBanner"]) {
    const image = routes.find((route) => route.slug === slug);
    assert.equal(image.config.image.acl, "public-read");
    assert.equal(image.config.image.maxFileSize, "4MB");
  }
  assert.equal(f.fetched(), 0);
});
test("forged callbacks cannot create trusted asset records", async (t) => {
  const f = await adapterFixture(t);
  const response = await fetch(`${f.url}?slug=resume`, { method: "POST", headers: { "content-type": "application/json", "uploadthing-hook": "callback", "x-uploadthing-signature": "hmac-sha256=invalid" }, body: JSON.stringify(callbackBody()) });
  assert.equal(response.status, 400);
  assert.equal(f.writes.size, 0);
  assert.equal(f.fetched(), 0);
});
test("signed callback stores private metadata without exposing a résumé URL", async (t) => {
  const f = await adapterFixture(t), payload = JSON.stringify(callbackBody());
  const signature = `hmac-sha256=${createHmac("sha256", apiKey).update(payload).digest("hex")}`;
  const response = await fetch(`${f.url}?slug=resume`, { method: "POST", headers: { "content-type": "application/json", "uploadthing-hook": "callback", "x-uploadthing-signature": signature }, body: payload });
  assert.equal(response.status, 200);
  const asset = f.writes.get("jobUploadAssets/synthetic-resume.pdf");
  assert.equal(asset.ownerId, "student");
  assert.equal(asset.kind, "resume");
  assert.equal(asset.contentType, "application/pdf");
  assert.equal(Object.hasOwn(asset, "url"), false);
  assert.equal(f.fetched(), 2);
});
