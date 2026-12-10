import { test } from "node:test";
import assert from "node:assert/strict";
import { deployJobs } from "./deploy-jobs.mjs";
test("publishes jobs functions before exposing their Hosting endpoints", () => {
  const calls = [];
  deployJobs((command, args) => { calls.push([command, args]); return { status: 0 }; });
  assert.deepEqual(calls.map(([, args]) => args.at(-1)), ["build", "firestore:rules,firestore:indexes", "functions:codovate-jobs", "hosting"]);
});
test("a server deployment failure prevents publishing the new jobs frontend", () => {
  let calls = 0;
  assert.throws(() => deployJobs(() => ({ status: ++calls === 3 ? 1 : 0 })), /Jobs deployment stopped/);
  assert.equal(calls, 3);
});
