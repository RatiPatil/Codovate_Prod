import { ref, getDownloadURL } from "firebase/storage";
import { storage } from "./firebase";
import { httpsLink } from "./communityData";
import { withTimeout } from "./authSupport";
export async function validateResumePdf(file) {
  if (!file || file.size === 0 || file.size > 5 * 1024 * 1024 || !/\.pdf$/i.test(file.name) || (file.type && file.type !== "application/pdf"))
    throw new Error("Choose a nonempty PDF résumé of 5 MB or less.");
  if (await file.slice(0, 5).text() !== "%PDF-")
    throw new Error("This file is not a valid PDF. Export your résumé as a PDF and try again.");
}
export function resumeError(error) {
  const code = String(error?.code || "");
  if (/resource-exhausted|quota/i.test(code)) return "Your résumé could not be saved because the service has reached its usage limit. Your selected file is still here; retry when service is restored.";
  if (/permission-denied|unauthenticated/.test(code)) return "Your résumé could not be saved. Sign in again and retry.";
  if (/unavailable|deadline-exceeded|network/.test(code)) return "The upload service could not be reached. Your selected file is still here; check your connection and retry.";
  if (/functions\/(internal|unknown)/.test(code)) return "The résumé upload service is unavailable. Your selected file is still here; please try again later.";
  return error?.message || "Your résumé was not confirmed as saved. Please retry.";
}
export async function saveResume(uid, { mode, file, url, expectedResumeVersion }, onProgress = () => {}) {
  if (!uid) throw new Error("Sign in before saving your résumé.");
  const { jobsCommand, uploadJobFile } = await import("./jobs/jobsApi");
  if (mode === "pdf") {
    await validateResumePdf(file);
    const upload = await uploadJobFile("resume", file, onProgress);
    return jobsCommand("savePlatformResume", { resumeAssetId: upload.assetId, ...(expectedResumeVersion === undefined ? {} : { expectedResumeVersion }) });
  }
  if (mode === "link") return jobsCommand("savePlatformResume", { resumeUrl: httpsLink(url, true), ...(expectedResumeVersion === undefined ? {} : { expectedResumeVersion }) });
  throw new Error("Choose a PDF upload or résumé link.");
}
export async function resumeDownloadUrl(profile, { applicationId, applicationSource } = {}) {
  if (profile?.resumeId) {
    const { openJobResume } = await import("./jobs/jobsApi");
    return openJobResume(profile.resumeId, applicationId, applicationSource);
  }
  // Existing résumé links and previously saved Firebase PDFs remain readable.
  // New uploads always use UploadThing and private signed downloads.
  if (profile?.resumeUrl) return httpsLink(profile.resumeUrl, true);
  if (!profile?.resumePath || !storage) throw new Error("No saved PDF is available. Upload a PDF or save a résumé link first.");
  return withTimeout(getDownloadURL(ref(storage, profile.resumePath)), "resume/open-timeout", 15000);
}
