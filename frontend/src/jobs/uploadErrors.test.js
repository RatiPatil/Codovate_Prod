import { expect, it } from "vitest";
import { UploadThingError } from "uploadthing/server";
import { uploadErrorMessage } from "./uploadErrors";

it.each([
  [{ error: "Private files are not allowed for free apps. Upgrade your app to a paid tier to enable private files." }, /Private résumé uploads are currently unavailable.*résumé link/],
  [{ error: "ACL overrides are not allowed" }, /access settings/],
  [{ code: "STORAGE_QUOTA_EXCEEDED" }, /upload limit/],
  [{ error: { code: "FILE_TOO_LARGE" } }, /file size/],
  [{ code: "FILE_LIMIT_EXCEEDED" }, /file size/],
  [{ message: "Unsupported file type" }, /file type/],
  [{ error: "Signature expired" }, /expired/],
  [{ code: "INVALID_API_KEY" }, /not configured correctly/],
])("explains an ingest rejection using its structured SDK response", (data, expected) => {
  const error = new UploadThingError({ code: "UPLOAD_FAILED", message: "XHR failed 400 Bad Request", data });
  expect(uploadErrorMessage(error)).toMatch(expected);
});
it("keeps unknown provider payloads and signed URLs out of the message", () => {
  const error = new UploadThingError({ code: "UPLOAD_FAILED", message: "XHR failed 400", data: {
    code: "UNKNOWN_REASON", message: "https://files.example/private?signature=secret", token: "private-token",
  } });
  expect(uploadErrorMessage(error)).toMatch(/HTTP 400/);
  expect(uploadErrorMessage(error)).not.toMatch(/secret|private-token|files.example|UNKNOWN_REASON/);
});
it("reports connectivity failures separately from an HTTP rejection", () => {
  expect(uploadErrorMessage(new Error('Failed to report event "upload" to UploadThing server'))).toMatch(/connection/);
  expect(uploadErrorMessage(new Error("XHR failed 0"))).toMatch(/connection/);
});
