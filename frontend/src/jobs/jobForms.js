import { z } from "zod";
import { jobError } from "./jobsApi";

const line = (label, minimum = 2, maximum = 180) =>
  z
    .string()
    .trim()
    .min(minimum, `${label} is required.`)
    .max(maximum, `Use ${maximum} characters or fewer.`);
const optionalLink = z.union([
  z.literal(""),
  z
    .url()
    .max(500)
    .refine((value) => {
      try {
        return new URL(value).protocol === "https:";
      } catch {
        return false;
      }
    }, "Use a full HTTPS link."),
]);
const skills = line("Skills", 1, 500)
  .transform((value) => [
    ...new Set(
      value
        .split(",")
        .map((skill) => skill.trim())
        .filter(Boolean),
    ),
  ])
  .refine(
    (value) =>
      value.length > 0 &&
      value.length <= 20 &&
      value.every((skill) => skill.length <= 60),
    "Add up to 20 skills, each under 60 characters.",
  );
export const employerSchema = z.object({
  companyName: line("Company name", 2, 150),
  headline: line("Company headline", 2, 180),
  website: optionalLink,
  location: line("Location"),
  description: line("About your company", 20, 6000),
});
export const applicantSchema = z.object({
  fullName: line("Full name", 2, 100),
  headline: line("Professional headline", 2, 180),
  location: line("Location"),
  bio: z.string().trim().max(4000),
  skills,
  portfolio: optionalLink,
  experience: z.string().trim().max(4000),
  education: line("Education", 2, 4000),
});
export const jobSchema = z
  .object({
    title: line("Job title", 3, 180),
    location: line("Location"),
    mode: z.enum(["Remote", "On-site", "Hybrid"]),
    employmentType: z.enum(["Full-time", "Part-time", "Contract"]),
    experienceLevel: z.enum(["Entry", "Mid", "Senior"]),
    skills,
    salaryMin: z.coerce.number().int().min(0).max(100000000),
    salaryMax: z.coerce.number().int().min(0).max(100000000),
    description: line("Job description", 30, 12000),
    responsibilities: z.string().trim().max(8000),
    requirements: z.string().trim().max(8000),
    deadline: z.iso.date("Choose a valid application deadline."),
    status: z.enum(["draft", "published", "closed"]),
  })
  .refine((value) => value.salaryMax >= value.salaryMin, {
    message: "Maximum salary must be at least the minimum.",
    path: ["salaryMax"],
  });
export function safeJobLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}
export function jobDate(value) {
  const date =
    value?.toDate?.() ||
    (value?.seconds ? new Date(value.seconds * 1000) : new Date(value));
  return Number.isNaN(date.getTime())
    ? "Date not available"
    : date.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}
export function messageFor(error) {
  return jobError(error);
}
