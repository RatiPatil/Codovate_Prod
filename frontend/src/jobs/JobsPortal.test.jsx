import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
const fake = vi.hoisted(() => ({
  session: {},
  upload: vi.fn(),
  command: vi.fn(),
  documents: {},
  list: { items: [], loading: false, error: null },
}));
vi.mock("../session", () => ({ useSession: () => fake.session }));
vi.mock("./jobsApi", () => ({
  useJobDocument: (collection) => ({
    item: fake.documents[collection] || null,
    loading: false,
    error: null,
  }),
  useJobsList: () => fake.list,
  jobsCommand: fake.command,
  uploadJobFile: fake.upload,
  openJobResume: vi.fn(),
  jobError: (error) => error?.message || "Unavailable",
}));
import JobsPortal from "./JobsPortal";
import { SafeRichText } from "./JobComponents";
import { applicantSchema, employerSchema, jobSchema } from "./jobForms";
function open(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/jobs/*" element={<JobsPortal />} />
        <Route path="/login" element={<p>Regular Codovate login</p>} />
      </Routes>
    </MemoryRouter>,
  );
}
beforeEach(() => {
  fake.session = {
    user: { uid: "student", displayName: "Student Patil" },
    profile: {
      name: "Student Patil",
      degree: "MCA",
      college: "Engineering College",
      graduationYear: "2027",
      skills: ["React"],
    },
  };
  fake.documents = {};
  fake.command.mockReset();
  fake.upload.mockReset();
});
afterEach(cleanup);
it("keeps job browsing public and links to official company listings", () => {
  fake.session = { user: null };
  open("/jobs");
  expect(screen.getByRole("heading", { name: "Explore roles" })).toBeTruthy();
  expect(
    screen
      .getByRole("link", { name: /Browse official company/ })
      .getAttribute("href"),
  ).toBe("/explore?type=job");
});
it("leaves the jobs directory uncluttered while keeping navigation inside the workspace", () => {
  open("/jobs");
  expect(screen.queryByRole("navigation", { name: "Jobs workspace" })).toBeNull();
  cleanup();
  open("/jobs/applicant");
  expect(screen.getByRole("navigation", { name: "Jobs workspace" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Explore jobs" }).getAttribute("href")).toBe("/jobs");
  cleanup();
  open("/jobs/employer");
  expect(screen.getByRole("navigation", { name: "Jobs workspace" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Company profile" }).getAttribute("href")).toBe("/jobs/employer/settings");
});
it("redirects signed-out applicant routes and blocks failed sessions", () => {
  fake.session = { user: null };
  open("/jobs/applicant");
  expect(screen.getByText("Regular Codovate login")).toBeTruthy();
  cleanup();
  fake.session = {
    user: { uid: "student" },
    sessionError: new Error("offline"),
    retrySession: vi.fn(),
  };
  open("/jobs/employer/settings");
  expect(
    screen.getByRole("button", { name: "Reconnect account" }),
  ).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: "Save company profile" }),
  ).toBeNull();
});
it("prefills academic information and disables profile save while a résumé uploads", async () => {
  let finish;
  fake.upload.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  open("/jobs/applicant/profile");
  expect(screen.getByLabelText("Education").value).toBe(
    "MCA · Engineering College · 2027",
  );
  fireEvent.change(screen.getByLabelText("Professional headline"), {
    target: { value: "Frontend developer" },
  });
  const save = screen.getByRole("button", { name: "Save applicant profile" });
  expect(save.disabled).toBe(false);
  const inputs = document.querySelectorAll('input[type="file"]');
  fireEvent.change(inputs[1], {
    target: {
      files: [
        new File(["%PDF-demo"], "resume.pdf", { type: "application/pdf" }),
      ],
    },
  });
  await waitFor(() => expect(save.disabled).toBe(true));
  await act(async () => finish({ assetId: "resume-owned-key" }));
  await waitFor(() => expect(save.disabled).toBe(false));
  expect(fake.command).not.toHaveBeenCalled();
});
it("renders rich text as safe React content instead of HTML", () => {
  render(
    <SafeRichText text={"**Experience**\n- <img src=x onerror=alert(1)>"} />,
  );
  expect(screen.getByText("Experience").tagName).toBe("STRONG");
  expect(document.querySelector("img")).toBeNull();
  expect(screen.getByText(/<img src=x/)).toBeTruthy();
});
it("rejects comma-only skills, malformed URLs, invalid dates and fractional salaries", () => {
  const applicant = {
    fullName: "Student",
    headline: "Developer",
    location: "Pune",
    bio: "",
    skills: ", ,",
    portfolio: "",
    experience: "",
    education: "MCA",
  };
  expect(applicantSchema.safeParse(applicant).success).toBe(false);
  expect(
    employerSchema.safeParse({
      companyName: "Company",
      headline: "Build better",
      website: "https://",
      location: "Pune",
      description: "A team building useful products.",
    }).success,
  ).toBe(false);
  const job = {
    title: "Developer",
    location: "Pune",
    mode: "Remote",
    employmentType: "Full-time",
    experienceLevel: "Entry",
    skills: "React",
    salaryMin: 0,
    salaryMax: 0,
    description: "Build meaningful features with our engineering team.",
    responsibilities: "",
    requirements: "",
    deadline: "2027-02-28",
    status: "draft",
  };
  expect(jobSchema.safeParse(job).success).toBe(true);
  expect(
    jobSchema.safeParse({ ...job, salaryMin: 1.5, salaryMax: 5 }).success,
  ).toBe(false);
  expect(
    jobSchema.safeParse({ ...job, salaryMin: 5, salaryMax: 0 }).success,
  ).toBe(false);
  expect(jobSchema.safeParse({ ...job, deadline: "2027-02-31" }).success).toBe(
    false,
  );
});
