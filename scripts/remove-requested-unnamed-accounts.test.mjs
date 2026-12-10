import { test } from "node:test";
import assert from "node:assert/strict";
import { assertUnnamed, cleanupRequestedAccounts, validateTargets } from "./remove-requested-unnamed-accounts.mjs";

const requestedUids = ["unnamed-test-a", "unnamed-test-b"];

function fixture() {
  const calls = [], named = new Set(), missing = new Set();
  const auth = {
    async getUser(uid) {
      if (missing.has(uid)) throw Object.assign(new Error("missing"), { code: "auth/user-not-found" });
      return { uid };
    },
    async updateUser(uid) { calls.push(["disable", uid]); },
    async revokeRefreshTokens(uid) { calls.push(["revoke", uid]); },
    async deleteUser(uid) { calls.push(["delete", uid]); },
  };
  const db = {
    collection(collection) { return { doc(uid) { return { path: `${collection}/${uid}`, uid }; } }; },
    async getAll(...refs) { return refs.map((ref) => ({ data: () => named.has(ref.uid) ? { name: "Student" } : undefined })); },
    async recursiveDelete(ref) { calls.push(["document", ref.path]); },
  };
  return { auth, db, calls, named, missing, uids: requestedUids, log: () => {} };
}

test("dry run performs no mutations", async () => {
  const f = fixture();
  await cleanupRequestedAccounts({ ...f, apply: false });
  assert.deepEqual(f.calls, []);
});
test("both accounts must pass preflight before any deletion", async () => {
  const f = fixture();
  f.named.add(requestedUids[1]);
  await assert.rejects(cleanupRequestedAccounts({ ...f, apply: true }), /now has a name/);
  assert.deepEqual(f.calls, []);
});
test("only requested UIDs can be removed and administrators are protected", () => {
  assert.throws(() => assertUnnamed("other", null, [], requestedUids), /outside/);
  assert.throws(() => assertUnnamed(requestedUids[0], { customClaims: { admin: true } }, [], requestedUids), /administrator/);
  assert.throws(() => assertUnnamed(requestedUids[0], null, [{ data: () => ({ fullName: "New name" }) }], requestedUids), /now has a name/);
});
test("apply disables, revokes and deletes exactly the two accounts", async () => {
  const f = fixture();
  await cleanupRequestedAccounts({ ...f, apply: true });
  assert.deepEqual(f.calls.filter(([kind]) => kind === "delete").map(([, uid]) => uid), [...requestedUids]);
  assert.deepEqual(f.calls.slice(0, 3).map(([kind]) => kind), ["disable", "revoke", "delete"]);
  assert.equal(f.calls.filter(([kind]) => kind === "document").length, 14);
  for (const [kind, path] of f.calls)
    if (kind === "document") assert.ok(requestedUids.some((uid) => path.endsWith(`/${uid}`)));
});
test("rerun cleans remaining documents for already deleted accounts", async () => {
  const f = fixture();
  requestedUids.forEach((uid) => f.missing.add(uid));
  await cleanupRequestedAccounts({ ...f, apply: true });
  assert.equal(f.calls.filter(([kind]) => kind === "delete").length, 0);
  assert.equal(f.calls.filter(([kind]) => kind === "document").length, 14);
});
test("transient Auth failures stop cleanup instead of deleting profiles", async () => {
  const f = fixture();
  f.auth.getUser = async () => { throw Object.assign(new Error("offline"), { code: "unavailable" }); };
  await assert.rejects(cleanupRequestedAccounts({ ...f, apply: true }), /offline/);
  assert.deepEqual(f.calls, []);
});

test("requires exactly two distinct locally supplied UIDs", () => {
  for (const value of [undefined, [], ["a"], ["a", "a"], ["a", "b", "c"], ["a/b", "b"]])
    assert.throws(() => validateTargets(value), /exactly two distinct/);
  assert.deepEqual(validateTargets(requestedUids), requestedUids);
});
