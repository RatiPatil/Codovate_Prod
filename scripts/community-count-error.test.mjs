import { test } from "node:test";
import assert from "node:assert/strict";
import { communityCountError } from "./community-count-error.mjs";

test("reports Firestore quota code, original message and operation instead of only 8", () => {
  const result = communityCountError({ code: 8, message: "8 RESOURCE_EXHAUSTED: Quota exceeded." }, "Reading Firestore publicStats/community");
  assert.equal(result.code, 8);
  assert.equal(result.message, "8 RESOURCE_EXHAUSTED: Quota exceeded.");
  assert.match(result.stage, /Reading Firestore/);
  assert.match(result.guidance, /quotas and billing/);
  assert.match(result.guidance, /quota reset/);
});
test("recognizes Auth quota errors without mislabeling permission failures", () => {
  assert.match(communityCountError({ code: "auth/quota-exceeded" }, "Counting accounts").guidance, /rate limit/);
  const result = communityCountError({ code: 7, message: "Permission denied", credentials: "private" }, "Reading count");
  assert.equal(result.message, "Permission denied");
  assert.doesNotMatch(result.guidance, /quota reset/);
  assert.doesNotMatch(JSON.stringify(result), /private|credentials/);
});
test("handles errors without codes and missing error messages", () => {
  assert.equal(communityCountError(new Error("Network unavailable"), "Reading count").message, "Network unavailable");
  assert.equal(communityCountError(null, "Initializing").code, "unknown");
});
