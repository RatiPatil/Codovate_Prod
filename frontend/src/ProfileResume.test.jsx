import { beforeEach, afterEach, it, expect, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
} from "@testing-library/react";
const fake = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("./resumeData", () => ({
  saveResume: fake.save,
  resumeDownloadUrl: vi.fn(),
  resumeError: (e) => e.message,
}));
import ProfileResume from "./ProfileResume";
const user = { uid: "alice" };
beforeEach(() => {
  fake.save.mockReset();
});
afterEach(cleanup);
it("provides an independent save action and rehydrates the saved link", async () => {
  fake.save.mockResolvedValue({ resumeUrl: "https://provider.example/resume" });
  const { rerender } = render(<ProfileResume user={user} profile={{}} />);
  fireEvent.change(screen.getByLabelText("HTTPS résumé link"), {
    target: { value: "https://provider.example/resume" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save résumé" }));
  await screen.findByText("Your résumé link has been saved to your profile.");
  expect(fake.save).toHaveBeenCalledWith(
    "alice",
    expect.objectContaining({
      mode: "link",
      url: "https://provider.example/resume",
    }),
  );
  rerender(
    <ProfileResume
      user={user}
      profile={{ resumeUrl: "https://provider.example/resume" }}
    />,
  );
  expect(screen.getByText("Saved résumé link")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /View current résumé/ }),
  ).toBeInTheDocument();
});
it("keeps the entered link for retry when saving fails", async () => {
  fake.save.mockRejectedValue(new Error("Save failed"));
  render(<ProfileResume user={user} profile={{}} />);
  fireEvent.change(screen.getByLabelText("HTTPS résumé link"), {
    target: { value: "https://provider.example/resume" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save résumé" }));
  await screen.findByRole("alert");
  expect(screen.getByLabelText("HTTPS résumé link")).toHaveValue("https://provider.example/resume");
  expect(
    screen.queryByText(/has been saved to your profile/),
  ).not.toBeInTheDocument();
});
it("offers only an HTTPS link and requires a valid value before saving", () => {
  render(<ProfileResume user={user} profile={{}} />);
  expect(screen.queryByRole("button", { name: "Upload PDF" })).not.toBeInTheDocument();
  expect(document.querySelector('input[type="file"]')).toBeNull();
  const input = screen.getByLabelText("HTTPS résumé link");
  expect(input).toBeRequired();
  expect(input.checkValidity()).toBe(false);
  fireEvent.change(input, {
    target: { value: "http://provider.example/resume" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save résumé" }));
  expect(input.checkValidity()).toBe(false);
  expect(fake.save).not.toHaveBeenCalled();
});

it("shows a saved private UploadThing résumé without a public URL", () => {
  render(<ProfileResume user={user} profile={{ resumeId: "private-resume-version", resumeProvider: "uploadthing", resumeUrl: "", resumePath: "" }} />);
  expect(screen.getByText("Saved PDF résumé")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /View current résumé/ })).toBeInTheDocument();
});
