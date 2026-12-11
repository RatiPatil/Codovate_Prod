import express from "express";
import { createUploadthing, createRouteHandler } from "uploadthing/express";
import { UTApi, UploadThingError } from "uploadthing/server";

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export function validateUploadFiles(kind, files) {
  if (!Array.isArray(files) || files.length !== 1) throw new Error("Upload one file at a time.");
  const [file] = files;
  const isResume = kind === "resume";
  if (!Number.isFinite(file.size) || file.size < 1 || file.size > (isResume ? 5 : 4) * 1024 * 1024)
    throw new Error(isResume ? "Choose a PDF résumé up to 5 MB." : "Choose an image up to 4 MB.");
  if (isResume ? file.type !== "application/pdf" : !IMAGE_TYPES.includes(file.type))
    throw new Error(isResume ? "Only PDF résumés are supported." : "Use a JPEG, PNG or WebP image.");
}

export function makeUploadsApp({ token, db, verifyToken, rateLimit, callbackUrl, isDev = false, fetcher = fetch }) {
  const f = createUploadthing();
  const api = new UTApi({ token });
  const route = (kind) => f(kind === "resume"
    ? { pdf: { maxFileSize: "5MB", maxFileCount: 1, acl: "private", contentDisposition: "attachment" } }
    : { image: { maxFileSize: "4MB", maxFileCount: 1, acl: "public-read", contentDisposition: "inline" } },
  { awaitServerData: true, presignedURLTTL: "5m" })
    .middleware(async ({ req, files }) => {
      try {
        const bearer = req.headers.authorization;
        if (typeof bearer !== "string" || !bearer.startsWith("Bearer ")) throw new Error("Sign in to upload a file.");
        const identity = await verifyToken(bearer.slice(7));
        if (!identity?.uid) throw new Error("Sign in to upload a file.");
        validateUploadFiles(kind, files);
        await rateLimit(identity.uid);
        return { uid: identity.uid, kind };
      } catch {
        throw new UploadThingError({ code: "FORBIDDEN", message: "Upload rejected. Sign in and choose a supported file within the size limit, then retry." });
      }
    })
    .onUploadComplete(async ({ metadata, file }) => {
      // This callback is authenticated by the UploadThing adapter's signature check.
      // Never persist or return a public URL for a private résumé.
      if (metadata.kind !== kind || typeof metadata.uid !== "string" || !metadata.uid || metadata.uid.length > 128 || metadata.uid.includes("/"))
        throw new UploadThingError({ code: "BAD_REQUEST", message: "Upload metadata does not match the selected route." });
      if (kind === "resume") {
        try {
          const signed = await api.generateSignedURL(file.key, { expiresIn: 120 });
          const response = await fetcher(signed.ufsUrl, { headers: { Range: "bytes=0-4" }, signal: AbortSignal.timeout(15000) });
          if (!response.ok) throw new Error("PDF verification failed.");
          const data = new Uint8Array(await response.arrayBuffer());
          if (new TextDecoder().decode(data.slice(0, 5)) !== "%PDF-") throw new Error("File is not a PDF.");
        } catch {
          await api.deleteFiles(file.key).catch(() => {});
          throw new UploadThingError({ code: "BAD_REQUEST", message: "The uploaded file could not be verified as a PDF. Please choose a valid PDF and retry." });
        }
      }
      const record = {
        ownerId: metadata.uid, kind, key: file.key, name: file.name.slice(0, 240), size: file.size,
        contentType: kind === "resume" ? "application/pdf" : file.type,
        ...(kind === "resume" ? {} : { url: file.ufsUrl }), createdAt: new Date(),
      };
      const ref = db.doc(`jobUploadAssets/${file.key}`);
      // Callbacks can be retried. Do not clear an existing résumé's binding.
      await db.runTransaction(async (tx) => {
        const existing = (await tx.get(ref)).data();
        if (existing && (existing.ownerId !== metadata.uid || existing.kind !== kind)) throw new Error("Upload ownership mismatch.");
        if (!existing) tx.create(ref, record);
      });
      return { assetId: file.key, ...(kind === "resume" ? {} : { url: file.ufsUrl }) };
    });
  const router = {
    employerLogo: route("employerLogo"), employerBanner: route("employerBanner"),
    applicantAvatar: route("applicantAvatar"), resume: route("resume"),
    profileAvatar: route("profileAvatar"), profileBanner: route("profileBanner"),
  };
  const app = express();
  app.disable("x-powered-by");
  const handler = createRouteHandler({ router, config: { token, callbackUrl, isDev, fetch: fetcher, logLevel: "Error" } });
  app.use("/api/jobs-uploads", handler);
  app.use("/", handler);
  return app;
}
