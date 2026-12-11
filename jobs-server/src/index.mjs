import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { onCall, onRequest, HttpsError } from "firebase-functions/v2/https";
import { defineSecret, defineString } from "firebase-functions/params";
import { UTApi } from "uploadthing/server";
import { authorizeResumeDownload, executeJobsCommand, JobsError, validateResumeDownloadRequest } from "./core.mjs";
import { makeUploadsApp } from "./uploads.mjs";

const app = getApps()[0] || initializeApp();
const db = getFirestore(app);
const auth = getAuth(app);
const uploadToken = defineSecret("UPLOADTHING_TOKEN");
const uploadCallbackUrl = defineString("JOBS_UPLOAD_CALLBACK_URL", { default: "https://codovate.in/api/jobs-uploads" });
const options = { region: "asia-south1", memory: "256MiB", maxInstances: 10, timeoutSeconds: 60 };

async function rateLimit(uid) {
  const ref = db.doc(`jobRateLimits/${uid}`), now = Date.now();
  await db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data();
    const sameWindow = current && now - current.windowStart < 60000;
    if (sameWindow && current.count >= 30) throw new HttpsError("resource-exhausted", "Too many requests. Please wait a minute before retrying.");
    tx.set(ref, { windowStart: sameWindow ? current.windowStart : now, count: sameWindow ? current.count + 1 : 1, updatedAt: new Date(now) });
  });
}
async function actor(request) {
  if (!request.auth?.uid) throw new HttpsError("unauthenticated", "Sign in to continue.");
  const account = await auth.getUser(request.auth.uid);
  if (account.disabled) throw new HttpsError("permission-denied", "This account is disabled.");
  // Callable auth has verified the ID token; enforce revoked-token checks too.
  const bearer = request.rawRequest.headers.authorization;
  if (typeof bearer !== "string" || !bearer.startsWith("Bearer ")) throw new HttpsError("unauthenticated", "Sign in again to continue.");
  await auth.verifyIdToken(bearer.slice(7), true);
  await rateLimit(account.uid);
  return { uid: account.uid, isPlatformAdmin: account.customClaims?.admin === true };
}
function safeError(error) {
  if (error instanceof HttpsError) return error;
  if (error instanceof JobsError) return new HttpsError(error.code, error.message);
  if (error?.code === 8 || error?.code === "resource-exhausted") return new HttpsError("resource-exhausted", "The database quota is temporarily exhausted. Please try again after service is restored.");
  if (String(error?.code || "").startsWith("auth/")) return new HttpsError("unauthenticated", "Sign in again to continue.");
  // Never return raw provider errors, tokens, private URLs or request payloads.
  return new HttpsError("internal", "The jobs service could not complete this request. Please retry.");
}
export const jobsCommand = onCall(options, async (request) => {
  try { return await executeJobsCommand({ db, uid: (await actor(request)).uid, data: request.data }); }
  catch (error) { throw safeError(error); }
});
export const jobsResumeDownload = onCall({ ...options, secrets: [uploadToken] }, async (request) => {
  try {
    const identity = await actor(request);
    const key = await authorizeResumeDownload({ db, ...identity, ...validateResumeDownloadRequest(request.data) });
    const signed = await new UTApi({ token: uploadToken.value() }).generateSignedURL(key, { expiresIn: 120 });
    return { url: signed.ufsUrl, expiresIn: 120 };
  } catch (error) { throw safeError(error); }
});
let uploads;
export const jobsUploads = onRequest({ ...options, secrets: [uploadToken], timeoutSeconds: 120,
  cors: [/^https:\/\/(www\.)?codovate\.in$/, /^https:\/\/codovate-dev\.(web\.app|firebaseapp\.com)$/, /^http:\/\/(localhost|127\.0\.0\.1):5173$/],
}, (req, res) => {
  uploads ||= makeUploadsApp({ token: uploadToken.value(), db, rateLimit,
    verifyToken: async (token) => auth.verifyIdToken(token, true),
    callbackUrl: uploadCallbackUrl.value(), isDev: process.env.FUNCTIONS_EMULATOR === "true",
  });
  return uploads(req, res);
});
