import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
const fake = vi.hoisted(() => ({ upload: vi.fn(), command: vi.fn() }));
vi.mock("./jobs/jobsApi", () => ({
  uploadJobFile: fake.upload,
  jobsCommand: fake.command,
  jobError: (error) => error?.message || "Try again",
}));
import ProfileMedia from "./ProfileMedia";
const user = {
  uid: "owner-a",
  email: "owner@example.test",
  photoURL: "https://example.test/google.jpg",
};
const profile = {
  name: "Student Patil",
  mediaVersion: 2,
  photoUrl: "https://example.test/original.jpg",
  bannerUrl: "https://example.test/banner.jpg",
};
const image = () =>
  new File(["image bytes"], "photo.png", { type: "image/png" });
beforeEach(() => {
  fake.upload.mockReset();
  fake.command.mockReset();
  fake.command.mockResolvedValue({ ok: true });
  URL.createObjectURL = vi.fn(() => "blob:profile-preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

it("shows existing images, identity and completion without storage requests", () => {
  render(<ProfileMedia user={user} profile={profile} />);
  expect(screen.getByRole("heading", { name: "STUDENT PATIL" })).toBeTruthy();
  expect(
    screen.getByAltText("Student Patil profile photo").getAttribute("src"),
  ).toBe(profile.photoUrl);
  expect(screen.getByLabelText("Profile completion")).toBeTruthy();
  expect(fake.upload).not.toHaveBeenCalled();
  expect(fake.command).not.toHaveBeenCalled();
});
it("does not save cancelled uploads or overwrite the existing image on upload failure", async () => {
  let finish;
  fake.upload.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  render(<ProfileMedia user={user} profile={profile} />);
  fireEvent.change(screen.getByLabelText("Choose profile photo"), {
    target: { files: [image()] },
  });
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /Uploading/ }).disabled).toBe(
      true,
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "Cancel changes" }));
  await act(async () => finish({ assetId: "discarded-upload" }));
  expect(
    screen.getByAltText("Student Patil profile photo").getAttribute("src"),
  ).toBe(profile.photoUrl);
  expect(
    screen.queryByRole("button", { name: "Save profile images" }),
  ).toBeNull();
  fake.upload.mockRejectedValue(new Error("Upload unavailable"));
  fireEvent.change(screen.getByLabelText("Choose profile photo"), {
    target: { files: [image()] },
  });
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Upload unavailable",
  );
  expect(
    screen.getByAltText("Student Patil profile photo").getAttribute("src"),
  ).toBe(profile.photoUrl);
  expect(fake.command).not.toHaveBeenCalled();
});
it("saves only changed assets with the captured media version and no caller-controlled owner", async () => {
  fake.upload.mockResolvedValue({ assetId: "owned-banner-key" });
  render(<ProfileMedia user={user} profile={profile} />);
  fireEvent.change(screen.getByLabelText("Choose cover image"), {
    target: { files: [image()] },
  });
  const save = await screen.findByRole("button", {
    name: "Save profile images",
  });
  fireEvent.click(save);
  await waitFor(() =>
    expect(fake.command).toHaveBeenCalledWith("saveProfileMedia", {
      bannerAssetId: "owned-banner-key",
      expectedMediaVersion: 2,
    }),
  );
  expect(
    await screen.findByText("Your profile images have been saved."),
  ).toBeTruthy();
});
it("discards pending results when the signed-in account changes", async () => {
  let finish;
  fake.upload.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const view = render(<ProfileMedia user={user} profile={profile} />);
  fireEvent.change(screen.getByLabelText("Choose profile photo"), {
    target: { files: [image()] },
  });
  view.rerender(
    <ProfileMedia
      user={{ uid: "owner-b", email: "b@example.test" }}
      profile={{ name: "New Owner" }}
    />,
  );
  await act(async () => finish({ assetId: "old-owner-asset" }));
  expect(
    screen.queryByRole("button", { name: "Save profile images" }),
  ).toBeNull();
  expect(fake.command).not.toHaveBeenCalled();
});
it("retains drafts after a failed save and respects explicitly removed Google-fallback photos", async () => {
  fake.command.mockRejectedValue(new Error("Please retry"));
  const view = render(<ProfileMedia user={user} profile={profile} />);
  fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
  fireEvent.click(screen.getByRole("button", { name: "Save profile images" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Please retry");
  expect(fake.command).toHaveBeenCalledWith("saveProfileMedia", {
    photoAssetId: "",
    expectedMediaVersion: 2,
  });
  expect(
    screen.getByRole("button", { name: "Save profile images" }).disabled,
  ).toBe(false);
  view.rerender(
    <ProfileMedia
      user={user}
      profile={{ ...profile, photoUrl: "", photoAssetId: "" }}
    />,
  );
  expect(screen.queryByAltText("Student Patil profile photo")).toBeNull();
});
