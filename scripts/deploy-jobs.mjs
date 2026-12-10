import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { commandInvocation } from "./deploy-onboarding.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
export const jobsDeploymentSteps = [
  ["npm", ["run", "build"]],
  ["npx", ["--yes", "firebase-tools@15.34.2", "deploy", "--project", "codovate-dev", "--only", "firestore:rules,firestore:indexes"]],
  ["npx", ["--yes", "firebase-tools@15.34.2", "deploy", "--project", "codovate-dev", "--only", "functions:codovate-jobs"]],
  ["npx", ["--yes", "firebase-tools@15.34.2", "deploy", "--project", "codovate-dev", "--only", "hosting"]],
];
export function deployJobs(run = (command, args) => {
  const invocation = commandInvocation(command, args);
  return spawnSync(invocation.command, invocation.args, { cwd: root, stdio: "inherit", shell: false });
}) {
  for (const [command, args] of jobsDeploymentSteps) {
    const result = run(command, args);
    if (result.error || result.status !== 0) throw new Error("Jobs deployment stopped. Resolve the failed step before retrying; Hosting is released only after the jobs server deploys successfully.");
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { deployJobs(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
