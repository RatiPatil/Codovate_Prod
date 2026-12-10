// One-time trusted cleanup of the two accounts explicitly identified by the owner.
// Target UIDs are supplied locally, never committed. ADC stays on the operator PC.
import { pathToFileURL } from "node:url";

export function validateTargets(uids) {
  if (!Array.isArray(uids) || uids.length !== 2 || new Set(uids).size !== 2 ||
    uids.some((uid) => typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)))
    throw new Error("Supply exactly two distinct account UIDs with --uids=UID1,UID2.");
  return uids;
}
const ownedCollections = [
  "users", "adminUsers", "memberProfiles", "discoveryPreferences",
  "mobileSharing", "teammateShortlists", "discoveryDismissals",
];

export function assertUnnamed(uid, account, snapshots, requestedUids) {
  if (!requestedUids.includes(uid)) throw new Error("UID is outside the requested cleanup.");
  if (account?.uid && account.uid !== uid) throw new Error("Account UID mismatch.");
  const claims = account?.customClaims || {};
  if (claims.admin || claims.role === "admin" || claims.superAdmin || claims.masterAdmin)
    throw new Error(`Refusing administrator account ${uid}.`);
  const records = snapshots.map((snapshot) => snapshot.data() || {});
  if ([account?.displayName, ...records.flatMap((d) => [d.name, d.fullName, d.displayName])]
    .some((name) => typeof name === "string" && name.trim()))
    throw new Error(`Account ${uid} now has a name; cleanup stopped.`);
  if (records.some((d) => d.admin || ["admin", "administrator", "mentor"].includes(d.role)))
    throw new Error(`Refusing privileged account ${uid}.`);
}

export async function cleanupRequestedAccounts({ auth, db, apply, uids, log = console.log }) {
  const requestedUids = validateTargets(uids);
  const plans = [];
  // Preflight both accounts before making any changes.
  for (const uid of requestedUids) {
    let account = null;
    try { account = await auth.getUser(uid); }
    catch (error) { if (error.code !== "auth/user-not-found") throw error; }
    const refs = ownedCollections.map((collection) => db.collection(collection).doc(uid));
    const snapshots = await db.getAll(...refs);
    assertUnnamed(uid, account, snapshots, requestedUids);
    plans.push({ uid, refs });
    log(JSON.stringify({ mode: apply ? "apply" : "dry-run", uid, authenticationAccountExists: !!account }));
  }
  if (!apply) { log("Read-only plan. No accounts or documents were changed."); return; }
  for (const { uid, refs } of plans) {
    // Recheck just before deletion; never interpret a transient Auth error as absence.
    let current = null;
    try { current = await auth.getUser(uid); }
    catch (error) { if (error.code !== "auth/user-not-found") throw error; }
    assertUnnamed(uid, current, await db.getAll(...refs), requestedUids);
    if (current) {
      await auth.updateUser(uid, { disabled: true });
      await auth.revokeRefreshTokens(uid);
      await auth.deleteUser(uid);
    }
    // Reruns finish document cleanup even if Auth deletion already succeeded.
    for (const ref of refs) await db.recursiveDelete(ref);
    log(JSON.stringify({ uid, removed: true, authenticationAccountDeleted: !!current }));
  }
  log(JSON.stringify({ project: "codovate-dev", cleanupComplete: true, targetedAccounts: requestedUids.length }));
}

async function main() {
  const args = process.argv.slice(2);
  if (args.filter((arg) => arg.startsWith("--uids=")).length !== 1 || !args.includes("--project=codovate-dev") || args.some((arg) =>
    !["--project=codovate-dev", "--apply", "--dry-run"].includes(arg) && !arg.startsWith("--uids=")) ||
    (args.includes("--apply") && args.includes("--dry-run")))
    throw new Error("Usage: node scripts/remove-requested-unnamed-accounts.mjs --project=codovate-dev --uids=UID1,UID2 [--dry-run | --apply]");
  const uids = validateTargets(args.find((arg) => arg.startsWith("--uids="))?.slice(7).split(","));
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST)
    throw new Error("Live cleanup refuses emulator environment variables.");
  const { initializeApp, applicationDefault } = await import("firebase-admin/app");
  const { getAuth } = await import("firebase-admin/auth");
  const { getFirestore } = await import("firebase-admin/firestore");
  const app = initializeApp({ projectId: "codovate-dev", credential: applicationDefault() });
  await cleanupRequestedAccounts({ auth: getAuth(app), db: getFirestore(app), apply: args.includes("--apply"), uids });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => { console.error(error.code || error.message); process.exitCode = 1; });
