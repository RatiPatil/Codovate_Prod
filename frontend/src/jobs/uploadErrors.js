// The SDK's "XHR failed 400" message hides the provider's JSON reason in data.
// Classify only known reasons; never display arbitrary response bodies, signed
// upload URLs, tokens, or provider diagnostics on a student's profile.
export function uploadErrorMessage(error) {
  const data = error?.data;
  const fields = [error?.code, error?.message];
  if (typeof data === "string") fields.push(data);
  else if (data && typeof data === "object") {
    fields.push(data.code, data.message);
    if (typeof data.error === "string") fields.push(data.error);
    else if (data.error && typeof data.error === "object") fields.push(data.error.code, data.error.message);
  }
  const reason = fields.filter((value) => typeof value === "string").map((value) => value.slice(0, 1000)).join(" ");
  if (/private files are not allowed for free apps/i.test(reason))
    return "Private résumé uploads are currently unavailable. You can use the résumé link option or contact Codovate support.";
  if (/\bacl\b|access.control|overrid.{0,30}(private|public|permission)/i.test(reason))
    return "The file service rejected this upload's access settings. Please contact Codovate support to enable uploads.";
  if (/quota|storage.limit|billing|payment|app.{0,20}(paused|disabled)/i.test(reason))
    return "The file service has reached its upload limit or is unavailable. Please try again later.";
  if (/file.{0,20}(too.large|size.{0,10}(exceed|mismatch)|limit.exceeded)|too.large|payload.too.large/i.test(reason))
    return "The file size was rejected. Choose an image up to 4 MB or a PDF up to 5 MB and retry.";
  if (/file.type|invalid.type|unsupported.{0,10}(file|type)|mime/i.test(reason))
    return "The file type was rejected. Choose a JPG, PNG or WebP image, or a PDF résumé.";
  if (/expir/i.test(reason))
    return "The upload link expired. Please select your file again and retry.";
  if (/invalid.{0,20}(api.key|token|signature)|unauthorized|invalid.server.config|missing.env/i.test(reason))
    return "File uploads are not configured correctly. Please contact Codovate support.";
  if (/forbidden|unauthenticated/i.test(reason))
    return "Upload access was denied. Please sign in again and retry with a supported file.";
  if (/network|fetch|xhr failed 0\b|failed to report event/i.test(reason))
    return "The upload service could not be reached. Please check your connection and retry.";
  if (/xhr failed 400\b/i.test(reason))
    return "The file service rejected this upload (HTTP 400). Please contact Codovate support if selecting the file again does not help.";
  return "The file could not be uploaded. Please try again or contact Codovate support if it continues.";
}
