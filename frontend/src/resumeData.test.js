import { beforeEach, it, expect, vi } from "vitest";
const mock = vi.hoisted(() => ({ upload: vi.fn(), command: vi.fn(), open: vi.fn() }));
vi.mock("./firebase", () => ({ storage: {} }));
vi.mock("firebase/storage", () => ({ ref: (_, path) => path, getDownloadURL: async () => "https://files.example/saved.pdf" }));
vi.mock("./jobs/jobsApi", () => ({ uploadJobFile: mock.upload, jobsCommand: mock.command, openJobResume: mock.open }));
import { saveResume, validateResumePdf, resumeDownloadUrl, resumeError } from "./resumeData";
const pdf = { name: "resume.pdf", size: 100, type: "application/pdf", slice: () => ({ text: async () => "%PDF-" }) };
beforeEach(() => {
  vi.clearAllMocks();
  mock.upload.mockResolvedValue({ assetId: "private-file.pdf" });
  mock.command.mockResolvedValue({ resumeId: "resume-version-1", resumeProvider: "uploadthing", resumeUrl: "", resumePath: "" });
  mock.open.mockResolvedValue("https://files.example/short-lived.pdf");
});
it("uploads through UploadThing and binds the private PDF through a server command", async () => {
  const progress = vi.fn();
  const result = await saveResume("alice", { mode: "pdf", file: pdf, expectedResumeVersion: 2 }, progress);
  expect(mock.upload).toHaveBeenCalledWith("resume", pdf, progress);
  expect(mock.command).toHaveBeenCalledWith("savePlatformResume", { resumeAssetId: "private-file.pdf", expectedResumeVersion: 2 });
  expect(result.resumeId).toBe("resume-version-1");
  expect(result.resumeUrl).toBe("");
});
it("saves a link through the server without uploading a file", async () => {
  await saveResume("alice", { mode: "link", url: "https://provider.example/resume" });
  expect(mock.upload).not.toHaveBeenCalled();
  expect(mock.command).toHaveBeenCalledWith("savePlatformResume", { resumeUrl: "https://provider.example/resume" });
});
it("rejects empty, oversized and disguised PDFs before uploading", async () => {
  for (const file of [{ ...pdf, size: 0 }, { ...pdf, size: 5242881 }, { ...pdf, name: "resume.docx" }, { ...pdf, slice: () => ({ text: async () => "<html" }) }])
    await expect(validateResumePdf(file)).rejects.toThrow();
  expect(mock.upload).not.toHaveBeenCalled();
});
it("an upload failure cannot save an unusable résumé reference", async () => {
  mock.upload.mockRejectedValueOnce(new Error("UploadThing unavailable"));
  await expect(saveResume("alice", { mode: "pdf", file: pdf })).rejects.toThrow("UploadThing unavailable");
  expect(mock.command).not.toHaveBeenCalled();
});
it("a failed metadata save is reported instead of announcing success", async () => {
  mock.command.mockRejectedValueOnce({ code: "functions/resource-exhausted" });
  await expect(saveResume("alice", { mode: "pdf", file: pdf })).rejects.toMatchObject({ code: "functions/resource-exhausted" });
  expect(resumeError({ code: "functions/resource-exhausted" })).toMatch(/usage limit/);
});
it("opens private UploadThing PDFs through authorized signed downloads", async () => {
  expect(await resumeDownloadUrl({ resumeId: "resume1" }, { applicationId: "alice_role", applicationSource: "platform" })).toBe("https://files.example/short-lived.pdf");
  expect(mock.open).toHaveBeenCalledWith("resume1", "alice_role", "platform");
});
it("keeps saved links and requests a fresh upload for legacy file paths", async () => {
  expect(await resumeDownloadUrl({ resumeUrl: "https://provider.example/resume", resumePath: "resumes/alice/resume.pdf" })).toBe("https://provider.example/resume");
  await expect(resumeDownloadUrl({ resumePath: "resumes/alice/resume.pdf" })).rejects.toThrow("Save a résumé link");
});
