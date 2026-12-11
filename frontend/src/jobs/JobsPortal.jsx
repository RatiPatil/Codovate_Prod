import { createContext, useContext, useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  BriefcaseBusiness,
  ArrowRight,
  Building2,
  FileText,
  LayoutDashboard,
  MapPin,
  Plus,
  Search,
  Bookmark,
  Check,
  X,
  Users,
} from "lucide-react";
import { useSession } from "../session";
import {
  jobsCommand,
  openJobResume,
  useJobDocument,
  useJobsList,
} from "./jobsApi";
import {
  applicantSchema,
  employerSchema,
  jobSchema,
  jobDate,
  messageFor,
} from "./jobForms";
import {
  AssetUpload,
  Field,
  JobCard,
  LoadState,
  Notice,
  Pagination,
  RichTextField,
  SafeRichText,
} from "./JobComponents";
import "./jobs.css";

const ToastContext = createContext(() => {});
function useToast() {
  return useContext(ToastContext);
}
function SignedIn({ children }) {
  const { user, loading, sessionError, retrySession } = useSession(),
    location = useLocation();
  if (loading)
    return (
      <p className="jobs-empty" role="status">
        Connecting your account…
      </p>
    );
  if (sessionError)
    return (
      <div className="jobs-empty">
        <Notice error>
          Your account connection needs attention. Reconnect before continuing.
        </Notice>
        <button className="button secondary" onClick={retrySession}>
          Reconnect account
        </button>
      </div>
    );
  return user ? (
    children
  ) : (
    <Navigate
      to="/login"
      replace
      state={{ from: location.pathname + location.search }}
    />
  );
}
function PortalLayout({ children }) {
  const location = useLocation(),
    employer = location.pathname.includes("/employer"),
    directory = /^\/jobs\/?$/.test(location.pathname),
    { user } = useSession();
  return (
    <div className="jobs-portal container">
      <div className="jobs-module-heading">
        <div>
          <span className="eyebrow">CODOVATE JOBS</span>
          <h1>
            {employer
              ? "Build your next great team."
              : "Your next role starts here."}
          </h1>
          <p>
            {employer
              ? "A clear workspace for your company, roles and applicants."
              : "Discover roles, tell your story and track your next move."}
          </p>
        </div>
        <Link
          className="button secondary"
          to={employer ? "/jobs" : "/jobs/employer"}
        >
          {employer ? "Explore jobs" : "For employers"}
          <ArrowRight size={16} />
        </Link>
      </div>
      {!directory && <nav className="jobs-local-nav" aria-label="Jobs workspace">
        {(employer
          ? [
              ["/jobs/employer", "Overview", LayoutDashboard],
              ["/jobs/employer/jobs", "Your jobs", BriefcaseBusiness],
              ["/jobs/employer/applicants", "Applicants", Users],
              ["/jobs/employer/settings", "Company profile", Building2],
            ]
          : [
              ["/jobs", "Explore jobs", Search],
              ...(user
                ? [
                    ["/jobs/applicant", "My dashboard", LayoutDashboard],
                    ["/jobs/applications", "Applied jobs", FileText],
                    ["/jobs/saved", "Saved jobs", Bookmark],
                    ["/jobs/applicant/profile", "Applicant profile", Users],
                  ]
                : []),
            ]
        ).map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end>
            <Icon size={16} />
            {label}
          </NavLink>
        ))}
      </nav>}
      {children}
    </div>
  );
}
export default function JobsPortal() {
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(""), 6500);
    return () => clearTimeout(id);
  }, [toast]);
  return (
    <ToastContext.Provider value={setToast}>
      <PortalLayout>
        <Routes>
          <Route index element={<JobDirectory />} />
          <Route
            path="applicant"
            element={
              <SignedIn>
                <ApplicantDashboard />
              </SignedIn>
            }
          />
          <Route
            path="applicant/profile"
            element={
              <SignedIn>
                <ApplicantProfile />
              </SignedIn>
            }
          />
          <Route
            path="applications"
            element={
              <SignedIn>
                <ApplicationList />
              </SignedIn>
            }
          />
          <Route
            path="saved"
            element={
              <SignedIn>
                <SavedJobs />
              </SignedIn>
            }
          />
          <Route
            path="employer"
            element={
              <SignedIn>
                <EmployerDashboard />
              </SignedIn>
            }
          />
          <Route
            path="employer/settings"
            element={
              <SignedIn>
                <EmployerProfile />
              </SignedIn>
            }
          />
          <Route
            path="employer/jobs"
            element={
              <SignedIn>
                <EmployerJobs />
              </SignedIn>
            }
          />
          <Route
            path="employer/jobs/new"
            element={
              <SignedIn>
                <JobEditor />
              </SignedIn>
            }
          />
          <Route
            path="employer/jobs/:jobId/edit"
            element={
              <SignedIn>
                <JobEditor />
              </SignedIn>
            }
          />
          <Route
            path="employer/applicants"
            element={
              <SignedIn>
                <ApplicationList employer />
              </SignedIn>
            }
          />
          <Route path=":id" element={<JobDetails />} />
          <Route
            path="*"
            element={
              <div className="jobs-empty">
                <h2>Page not found</h2>
                <Link to="/jobs">Explore jobs</Link>
              </div>
            }
          />
        </Routes>
      </PortalLayout>
      {toast && (
        <div role="status" className="jobs-toast">
          <Check size={18} />
          {toast}
          <button
            onClick={() => setToast("")}
            aria-label="Dismiss notification"
          >
            <X size={16} />
          </button>
        </div>
      )}
    </ToastContext.Provider>
  );
}
function JobDirectory() {
  const [params, setParams] = useSearchParams(),
    filters = Object.fromEntries(params),
    state = useJobsList({ scope: "public", filters });
  function filter(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setParams(
      Object.fromEntries(
        [...data.entries()].map(([k, v]) => [k, v.trim()]).filter(([, v]) => v),
      ),
    );
  }
  return (
    <>
      <form
        className="jobs-filter-panel"
        onSubmit={filter}
        key={params.toString()}
      >
        <label className="jobs-search">
          <Search size={20} />
          <input
            name="search"
            defaultValue={params.get("search") || ""}
            placeholder="Search job title"
            aria-label="Search job title"
          />
        </label>
        <label>
          <span>City</span>
          <input
            name="location"
            defaultValue={params.get("location") || ""}
            placeholder="Any city"
          />
        </label>
        <label>
          <span>Work mode</span>
          <select name="mode" defaultValue={params.get("mode") || ""}>
            <option value="">Any work mode</option>
            {["Remote", "On-site", "Hybrid"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Employment</span>
          <select
            name="employmentType"
            defaultValue={params.get("employmentType") || ""}
          >
            <option value="">All types</option>
            {["Full-time", "Part-time", "Contract"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Experience</span>
          <select
            name="experienceLevel"
            defaultValue={params.get("experienceLevel") || ""}
          >
            <option value="">All levels</option>
            {["Entry", "Mid", "Senior"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <button className="button" type="submit">
          Find jobs
          <ArrowRight size={16} />
        </button>
        {params.size > 0 && (
          <button
            type="button"
            className="text-link"
            onClick={() => setParams({})}
          >
            Clear filters
          </button>
        )}
      </form>
      <div className="jobs-section-heading">
        <div>
          <span className="eyebrow">FIND YOUR NEXT MOVE</span>
          <h2>Explore roles</h2>
        </div>
        <Link to="/jobs/applicant/profile" className="text-link">
          Build your applicant profile
          <ArrowRight size={15} />
        </Link>
      </div>
      <p className="jobs-official-link">
        <Link to="/explore?type=job" className="text-link">
          Browse official company listings
          <ArrowRight size={15} />
        </Link>
      </p>
      <LoadState
        state={state}
        empty="Your next opportunity is on its way"
        hint="Published employer jobs will appear here. Try adjusting your title, city or work-mode filters."
      >
        <div className="jobs-card-grid">
          {state.items.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      </LoadState>
      <Pagination state={state} />
    </>
  );
}
function JobDetails() {
  const { id } = useParams(),
    { user } = useSession(),
    { item: job, loading, error } = useJobDocument("jobPosts", id);
  const applicant = useJobDocument("jobApplicantProfiles", user?.uid),
    bookmark = useJobDocument(
      "jobBookmarks",
      user ? `${user.uid}_${id}` : null,
    ),
    toast = useToast();
  const [applying, setApplying] = useState(false),
    [saving, setSaving] = useState(false),
    [actionError, setActionError] = useState("");
  async function save() {
    setSaving(true);
    setActionError("");
    try {
      await jobsCommand("saveJobBookmark", {
        jobId: id,
        saved: !bookmark.item,
      });
      toast(
        bookmark.item
          ? "Job removed from saved jobs."
          : "Job saved to your workspace.",
      );
    } catch (e) {
      setActionError(messageFor(e));
    } finally {
      setSaving(false);
    }
  }
  if (loading)
    return (
      <p role="status" className="jobs-empty">
        Loading job…
      </p>
    );
  if (error) return <Notice error>{messageFor(error)}</Notice>;
  if (!job)
    return (
      <div className="jobs-empty">
        <h2>This job is not available</h2>
        <Link to="/jobs">Back to jobs</Link>
      </div>
    );
  const closesAt =
    job.closesAt?.toMillis?.() ||
    (job.closesAt?.seconds
      ? job.closesAt.seconds * 1000
      : new Date(`${job.deadline}T23:59:59.999+05:30`).getTime());
  const closed = job.status !== "published" || closesAt < Date.now();
  return (
    <>
      <Link className="text-link" to="/jobs">
        ← All jobs
      </Link>
      <div className="jobs-detail-grid">
        <article className="panel jobs-detail">
          <div className="jobs-detail-brand">
            {job.logoUrl && <img src={job.logoUrl} alt="" />}
            <div>
              <p>{job.companyName}</p>
              <h2>{job.title}</h2>
            </div>
          </div>
          <div className="jobs-card-meta">
            <span>
              <MapPin size={15} />
              {job.location}
            </span>
            <span>{job.mode}</span>
            <span>{job.employmentType}</span>
            <span>{job.experienceLevel} level</span>
          </div>
          <div className="jobs-skills">
            {job.skills?.map((skill) => (
              <span key={skill}>{skill}</span>
            ))}
          </div>
          <h3>About the role</h3>
          <SafeRichText text={job.description} />
          <h3>What you’ll do</h3>
          <SafeRichText text={job.responsibilities} />
          <h3>What you’ll bring</h3>
          <SafeRichText text={job.requirements} />
        </article>
        <aside className="panel jobs-apply-panel">
          <span className="eyebrow">TAKE THE NEXT STEP</span>
          <h2>{closed ? "Applications closed" : "Ready to apply?"}</h2>
          <dl>
            <dt>Application deadline</dt>
            <dd>
              {jobDate(job.deadline)}
              <br />
              <small>11:59 p.m. India time</small>
            </dd>
            <dt>Annual salary</dt>
            <dd>
              {job.salaryMax
                ? `₹${Number(job.salaryMin).toLocaleString("en-IN")} – ₹${Number(job.salaryMax).toLocaleString("en-IN")}`
                : "Not disclosed"}
            </dd>
          </dl>
          {user?.uid === job.ownerId ? (
            <Link className="button full" to={`/jobs/employer/jobs/${id}/edit`}>
              Manage this job
            </Link>
          ) : user ? (
            <button
              className="button full"
              disabled={closed || applicant.loading}
              onClick={() => setApplying(true)}
            >
              Apply now
              <ArrowRight size={16} />
            </button>
          ) : (
            <Link
              className="button full"
              to="/login"
              state={{ from: `/jobs/${id}` }}
            >
              Sign in to apply
            </Link>
          )}
          {user && user.uid !== job.ownerId && (
            <button
              className="button secondary full"
              disabled={saving || bookmark.loading}
              onClick={save}
            >
              <Bookmark
                size={16}
                fill={bookmark.item ? "currentColor" : "none"}
              />
              {saving ? "Saving…" : bookmark.item ? "Saved job" : "Save job"}
            </button>
          )}
          <p className="hint">
            Your résumé is shared with this employer only when you apply.
          </p>
          <Notice error>{actionError}</Notice>
        </aside>
      </div>
      {applying && (
        <ApplyModal
          job={job}
          applicant={applicant.item}
          onClose={() => setApplying(false)}
        />
      )}
    </>
  );
}
function ApplyModal({ job, applicant, onClose }) {
  const toast = useToast(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const previous = document.activeElement;
    const dialog = document.getElementById("jobs-apply-dialog");
    dialog?.focus();
    const key = (e) => {
      if (e.key === "Escape" && !busy) onClose();
      if (e.key === "Tab") {
        const nodes = [
          ...dialog.querySelectorAll("button:not(:disabled), a, textarea"),
        ];
        const first = nodes[0],
          last = nodes.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus?.();
    };
  }, [busy, onClose]);
  async function apply(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await jobsCommand("apply", {
        jobId: job.id,
        resumeId: applicant.resumeId,
        coverNote: new FormData(e.currentTarget).get("coverNote").trim(),
      });
      toast("Application submitted. Track it in Applied jobs.");
      onClose();
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="jobs-modal-backdrop">
      <section
        className="panel jobs-modal"
        id="jobs-apply-dialog"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="jobs-apply-title"
      >
        <button
          className="jobs-modal-close jobs-icon-button"
          onClick={onClose}
          disabled={busy}
          aria-label="Close application"
        >
          <X size={20} />
        </button>
        <span className="eyebrow">YOUR NEXT CHAPTER</span>
        <h2 id="jobs-apply-title">Apply for {job.title}</h2>
        <p>{job.companyName}</p>
        {!applicant?.resumeId ? (
          <>
            <Notice>
              Complete your applicant profile and save a PDF résumé before
              applying.
            </Notice>
            <Link className="button" to="/jobs/applicant/profile">
              Complete applicant profile
            </Link>
          </>
        ) : (
          <form onSubmit={apply}>
            <div className="jobs-resume-summary">
              <FileText size={22} />
              <div>
                <strong>{applicant.resumeName || "Your saved résumé"}</strong>
                <p>This version will stay attached to this application.</p>
              </div>
            </div>
            <label className="jobs-field">
              <span>
                Message to the employer <small>(optional)</small>
              </span>
              <textarea
                name="coverNote"
                maxLength={2000}
                rows={5}
                placeholder="Share why you’re interested in the role."
              />
            </label>
            <Notice error>{error}</Notice>
            <button className="button full" disabled={busy}>
              {busy ? "Submitting…" : "Submit application"}
              <ArrowRight size={16} />
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
function ApplicantDashboard() {
  const { user } = useSession(),
    profile = useJobDocument("jobApplicantProfiles", user.uid),
    applications = useJobsList({ scope: "applications" });
  const completion = [
    profile.item?.fullName,
    profile.item?.headline,
    profile.item?.location,
    profile.item?.education,
    profile.item?.skills?.length,
    profile.item?.resumeId,
  ].filter(Boolean).length;
  return (
    <>
      <section className="panel jobs-welcome">
        <div>
          <span className="eyebrow">APPLICANT WORKSPACE</span>
          <h2>
            {profile.item?.fullName
              ? `Welcome back, ${profile.item.fullName.split(" ")[0]}.`
              : "Make your experience count."}
          </h2>
          <p>
            A clear profile makes it easier for employers to understand what you
            bring.
          </p>
          <Link className="button" to="/jobs/applicant/profile">
            {completion === 6 ? "Update your profile" : "Complete your profile"}
            <ArrowRight size={16} />
          </Link>
        </div>
        <div className="jobs-completion">
          <strong>{Math.round((completion / 6) * 100)}%</strong>
          <span>Applicant profile</span>
          <progress
            value={completion}
            max={6}
            aria-label="Applicant profile completeness"
          />
        </div>
      </section>
      <div className="jobs-section-heading">
        <h2>Recent applications</h2>
        <Link className="text-link" to="/jobs/applications">
          View applied jobs
          <ArrowRight size={16} />
        </Link>
      </div>
      <ApplicationRows state={applications} limit={5} />
    </>
  );
}
const applicantDefaults = {
  fullName: "",
  headline: "",
  location: "",
  bio: "",
  skills: "",
  portfolio: "",
  experience: "",
  education: "",
};
function ApplicantProfile() {
  const { user, profile: student } = useSession(),
    state = useJobDocument("jobApplicantProfiles", user.uid),
    toast = useToast();
  const [avatar, setAvatar] = useState(null),
    [resume, setResume] = useState(null),
    [error, setError] = useState(""),
    [uploads, setUploads] = useState({});
  const uploading = Object.values(uploads).some(Boolean);
  const form = useForm({
      resolver: zodResolver(applicantSchema),
      defaultValues: applicantDefaults,
    }),
    {
      register,
      handleSubmit,
      reset,
      formState: { errors, isDirty, isSubmitting },
    } = form;
  useEffect(() => {
    if (!isDirty)
      reset({
        ...applicantDefaults,
        fullName: student?.name || user.displayName || "",
        location: student?.city || "",
        education: [student?.degree, student?.college, student?.graduationYear]
          .filter(Boolean)
          .join(" · "),
        ...(state.item || {}),
        skills: (state.item?.skills || student?.skills || []).join(", "),
      });
  }, [state.item, student?.name, user.displayName, reset]);
  async function save(values) {
    if (uploading) return;
    setError("");
    try {
      await jobsCommand("saveApplicantProfile", {
        profile: {
          ...values,
          avatarAssetId: avatar ?? state.item?.avatarAssetId ?? "",
        },
        ...(resume ? { resumeAssetId: resume } : {}),
        expectedVersion: state.item?.version || 0,
      });
      toast("Applicant profile saved.");
      reset({ ...values, skills: values.skills.join(", ") });
      setResume(null);
      setAvatar(null);
    } catch (e) {
      setError(messageFor(e));
    }
  }
  if (state.loading)
    return (
      <p className="jobs-empty" role="status">
        Loading your profile…
      </p>
    );
  if (state.error) return <Notice error>{messageFor(state.error)}</Notice>;
  return (
    <section className="panel jobs-profile">
      <div className="jobs-section-heading">
        <div>
          <span className="eyebrow">SHOW WHAT YOU BRING</span>
          <h2>Your applicant profile</h2>
          <p>
            Your contact and résumé details are shared through applications, not
            public listings.
          </p>
        </div>
      </div>
      <form onSubmit={handleSubmit(save)}>
        <fieldset disabled={isSubmitting}>
          <AssetUpload
            kind="avatar"
            label="Profile photo"
            initialUrl={state.item?.avatarUrl}
            onChange={setAvatar}
            onBusyChange={(busy) =>
              setUploads((current) => ({ ...current, avatar: busy }))
            }
          />
          <div className="jobs-form-grid">
            <Field
              label="Full name"
              name="fullName"
              register={register}
              errors={errors}
              autoComplete="name"
            />
            <Field
              label="Professional headline"
              name="headline"
              register={register}
              errors={errors}
              placeholder="e.g. Frontend developer"
            />
            <Field
              label="City / location"
              name="location"
              register={register}
              errors={errors}
            />
            <Field
              label="Portfolio / GitHub"
              name="portfolio"
              register={register}
              errors={errors}
              placeholder="https://"
            />
            <Field
              label="Skills, separated by commas"
              name="skills"
              register={register}
              errors={errors}
              className="jobs-wide"
            />
          </div>
          <Field label="About you" name="bio" errors={errors}>
            <textarea {...register("bio")} rows={4} maxLength={4000} />
          </Field>
          <Field label="Education" name="education" errors={errors}>
            <textarea
              {...register("education")}
              rows={3}
              placeholder="Degree, institution and graduation year"
            />
          </Field>
          <Field
            label="Experience and projects"
            name="experience"
            errors={errors}
          >
            <textarea
              {...register("experience")}
              rows={5}
              placeholder="Describe work, internships or projects you’re proud of."
            />
          </Field>
          <div className="jobs-form-section">
            <h3>Your résumé</h3>
            <p>
              Upload a PDF. Each saved replacement creates a new version;
              earlier applications keep their original résumé.
            </p>
            <AssetUpload
              kind="resume"
              label="Résumé PDF"
              initialName={
                state.item?.resumeName ||
                (state.item?.resumeId ? "Saved résumé" : "")
              }
              onChange={setResume}
              onBusyChange={(busy) =>
                setUploads((current) => ({ ...current, resume: busy }))
              }
            />
            {state.item?.resumeId && (
              <ResumeLink resumeId={state.item.resumeId} />
            )}
          </div>
          <Notice error>{error}</Notice>
          <div className="jobs-form-actions">
            <button
              className="button"
              disabled={
                isSubmitting ||
                uploading ||
                (!isDirty && avatar === null && !resume)
              }
            >
              {isSubmitting ? "Saving…" : "Save applicant profile"}
              <Check size={16} />
            </button>
            <span className="hint">
              {isDirty || avatar !== null || resume
                ? "You have unsaved changes"
                : "Your details are up to date"}
            </span>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
function ResumeLink({ resumeId, applicationId }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function open() {
    setBusy(true);
    setError("");
    const popup = window.open("about:blank", "_blank");
    if (popup) popup.opener = null;
    try {
      const result = await openJobResume(resumeId, applicationId);
      const url = typeof result === "string" ? result : result.url;
      if (!popup) throw new Error("Allow pop-ups to view this résumé.");
      popup.location.href = url;
    } catch (e) {
      popup?.close();
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="text-link"
        onClick={open}
        type="button"
        disabled={busy}
      >
        <FileText size={15} />
        {busy ? "Opening…" : "View résumé"}
      </button>
      <Notice error>{error}</Notice>
    </>
  );
}
function ApplicationList({ employer = false }) {
  const [params] = useSearchParams(),
    state = useJobsList({
      scope: employer ? "received" : "applications",
      jobId: params.get("job") || undefined,
    });
  return (
    <>
      <div className="jobs-section-heading">
        <div>
          <span className="eyebrow">
            {employer ? "MEET YOUR CANDIDATES" : "EVERY NEXT STEP"}
          </span>
          <h2>{employer ? "Received applications" : "Your applied jobs"}</h2>
        </div>
        {employer && params.get("job") && (
          <Link to="/jobs/employer/applicants" className="text-link">
            All applications
          </Link>
        )}
      </div>
      <ApplicationRows state={state} employer={employer} />
      <Pagination state={state} />
    </>
  );
}
function ApplicationRows({ state, employer = false, limit }) {
  return (
    <LoadState
      state={state}
      empty={
        employer
          ? "No applications received yet"
          : "Your first application starts here"
      }
      hint={
        employer
          ? "When applicants apply to your published roles, you can review them here."
          : "Find a role that fits and apply using your Codovate applicant profile."
      }
    >
      <div className="jobs-application-list">
        {state.items.slice(0, limit || state.items.length).map((item) => (
          <ApplicationRow
            key={item.id}
            item={item}
            employer={employer}
            refresh={state.refresh}
          />
        ))}
      </div>
    </LoadState>
  );
}
function ApplicationRow({ item, employer, refresh }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    toast = useToast();
  async function update(status) {
    setBusy(true);
    setError("");
    try {
      await jobsCommand(
        employer ? "reviewApplication" : "withdrawApplication",
        { applicationId: item.id, ...(employer ? { status } : {}) },
      );
      toast(
        employer ? "Application status updated." : "Application withdrawn.",
      );
      refresh?.();
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="panel jobs-application-row">
      <div>
        <p>
          {employer
            ? item.applicantName || item.studentName || "Applicant"
            : item.companyName}
        </p>
        <h3>
          <Link to={`/jobs/${item.jobId}`}>{item.jobTitle || item.title}</Link>
        </h3>
        <span className="hint">Applied {jobDate(item.createdAt)}</span>
        {employer && (
          <>
            <p className="jobs-applicant-headline">
              {item.headline}
              {item.location ? ` · ${item.location}` : ""}
            </p>
            <div className="jobs-skills">
              {item.skills?.map((skill) => (
                <span key={skill}>{skill}</span>
              ))}
            </div>
          </>
        )}
        {employer && item.coverNote && (
          <p className="jobs-application-note">{item.coverNote}</p>
        )}
      </div>
      <div className="jobs-application-actions">
        <span className={`jobs-status status-${item.status}`}>
          {String(item.status || "submitted").replace(/_/g, " ")}
        </span>
        {item.resumeId && (
          <ResumeLink
            resumeId={item.resumeId}
            applicationId={employer ? item.id : undefined}
          />
        )}
        {employer && item.status !== "withdrawn" ? (
          <label className="jobs-field">
            <span className="sr-only">
              Application status for {item.applicantName || item.jobTitle}
            </span>
            <select
              disabled={busy}
              value={item.status}
              onChange={(e) => update(e.target.value)}
            >
              <option value="submitted" disabled>
                Submitted
              </option>
              {["under_review", "shortlisted", "selected", "rejected"].map(
                (status) => (
                  <option key={status} value={status}>
                    {status.replace(/_/g, " ")}
                  </option>
                ),
              )}
            </select>
          </label>
        ) : (
          !employer &&
          ["submitted", "under_review"].includes(item.status) && (
            <button
              className="text-link"
              disabled={busy}
              onClick={() => update()}
            >
              {busy ? "Withdrawing…" : "Withdraw application"}
            </button>
          )
        )}
        <Notice error>{error}</Notice>
      </div>
    </article>
  );
}
function SavedJobs() {
  const state = useJobsList({ scope: "saved" }),
    toast = useToast(),
    [error, setError] = useState("");
  async function remove(id) {
    try {
      await jobsCommand("saveJobBookmark", { jobId: id, saved: false });
      toast("Job removed from saved jobs.");
      state.refresh();
    } catch (e) {
      setError(messageFor(e));
    }
  }
  return (
    <>
      <div className="jobs-section-heading">
        <h2>Saved jobs</h2>
        <Link to="/jobs" className="text-link">
          Explore jobs
        </Link>
      </div>
      <Notice error>{error}</Notice>
      <LoadState
        state={state}
        empty="Keep your next move close"
        hint="Save jobs from their details page to return to them here."
      >
        <div className="jobs-application-list">
          {state.items.map((item) => (
            <article key={item.id} className="panel jobs-application-row">
              <div>
                <p>{item.companyName}</p>
                <h3>
                  <Link to={`/jobs/${item.jobId}`}>{item.title}</Link>
                </h3>
                <p>
                  {item.location} · {item.mode}
                </p>
              </div>
              <button className="text-link" onClick={() => remove(item.jobId)}>
                Remove saved job
              </button>
            </article>
          ))}
        </div>
      </LoadState>
      <Pagination state={state} />
    </>
  );
}
function EmployerDashboard() {
  const { user } = useSession(),
    profile = useJobDocument("jobEmployerProfiles", user.uid),
    jobs = useJobsList({ scope: "employer" });
  return (
    <>
      <section className="panel jobs-welcome">
        <div>
          <span className="eyebrow">EMPLOYER WORKSPACE</span>
          <h2>{profile.item?.companyName || "Introduce your company."}</h2>
          <p>
            {profile.item?.headline ||
              "Create a company profile, publish meaningful roles and manage every application in one place."}
          </p>
          <div className="jobs-inline-actions">
            <Link
              className="button"
              to={
                profile.item
                  ? "/jobs/employer/jobs/new"
                  : "/jobs/employer/settings"
              }
            >
              {profile.item ? "Post a job" : "Complete company profile"}
              <Plus size={16} />
            </Link>
            <Link className="button secondary" to="/jobs/employer/settings">
              Company settings
            </Link>
          </div>
        </div>
        <Building2 className="jobs-welcome-icon" size={70} />
      </section>
      <div className="jobs-section-heading">
        <h2>Recent jobs</h2>
        <Link to="/jobs/employer/jobs" className="text-link">
          Manage all jobs
          <ArrowRight size={16} />
        </Link>
      </div>
      <LoadState
        state={jobs}
        empty="Create your first opportunity"
        hint="Start with your company profile, then create and publish your first role."
      >
        <div className="jobs-card-grid">
          {jobs.items.slice(0, 4).map((job) => (
            <JobCard key={job.id} job={job} employer />
          ))}
        </div>
      </LoadState>
    </>
  );
}
const employerDefaults = {
  companyName: "",
  headline: "",
  website: "",
  location: "",
  description: "",
};
function EmployerProfile() {
  const { user } = useSession(),
    state = useJobDocument("jobEmployerProfiles", user.uid),
    toast = useToast(),
    [logo, setLogo] = useState(null),
    [banner, setBanner] = useState(null),
    [error, setError] = useState(""),
    [uploads, setUploads] = useState({});
  const uploading = Object.values(uploads).some(Boolean);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = useForm({
    resolver: zodResolver(employerSchema),
    defaultValues: employerDefaults,
  });
  useEffect(() => {
    if (!isDirty) reset({ ...employerDefaults, ...(state.item || {}) });
  }, [state.item, reset]);
  async function save(profile) {
    if (uploading) return;
    setError("");
    try {
      await jobsCommand("saveEmployerProfile", {
        profile: {
          ...profile,
          logoAssetId: logo ?? state.item?.logoAssetId ?? "",
          bannerAssetId: banner ?? state.item?.bannerAssetId ?? "",
        },
        expectedVersion: state.item?.version || 0,
      });
      toast("Company profile saved.");
      reset(profile);
      setLogo(null);
      setBanner(null);
    } catch (e) {
      setError(messageFor(e));
    }
  }
  if (state.loading)
    return (
      <p role="status" className="jobs-empty">
        Loading company profile…
      </p>
    );
  if (state.error) return <Notice error>{messageFor(state.error)}</Notice>;
  return (
    <section className="panel jobs-profile">
      <span className="eyebrow">THE PEOPLE BEHIND THE ROLE</span>
      <h2>Your company profile</h2>
      <p>
        Give applicants a clear introduction to your company and the work you
        do.
      </p>
      <form onSubmit={handleSubmit(save)}>
        <fieldset disabled={isSubmitting}>
          <AssetUpload
            kind="banner"
            label="Company banner"
            initialUrl={state.item?.bannerUrl}
            onChange={setBanner}
            onBusyChange={(busy) =>
              setUploads((current) => ({ ...current, banner: busy }))
            }
          />
          <AssetUpload
            kind="logo"
            label="Company logo"
            initialUrl={state.item?.logoUrl}
            onChange={setLogo}
            onBusyChange={(busy) =>
              setUploads((current) => ({ ...current, logo: busy }))
            }
          />
          <div className="jobs-form-grid">
            <Field
              label="Company name"
              name="companyName"
              register={register}
              errors={errors}
            />
            <Field
              label="Company headline"
              name="headline"
              register={register}
              errors={errors}
              placeholder="A short introduction"
            />
            <Field
              label="Website"
              name="website"
              register={register}
              errors={errors}
              placeholder="https://"
            />
            <Field
              label="City / location"
              name="location"
              register={register}
              errors={errors}
            />
          </div>
          <Field label="About your company" name="description" errors={errors}>
            <textarea
              {...register("description")}
              rows={6}
              placeholder="What you build, who you serve and what makes your team special."
            />
          </Field>
          <Notice error>{error}</Notice>
          <div className="jobs-form-actions">
            <button
              className="button"
              disabled={
                isSubmitting ||
                uploading ||
                (!isDirty && logo === null && banner === null)
              }
            >
              {isSubmitting ? "Saving…" : "Save company profile"}
              <Check size={16} />
            </button>
            <span className="hint">
              {isDirty || logo !== null || banner !== null
                ? "You have unsaved changes"
                : "Your details are up to date"}
            </span>
          </div>
        </fieldset>
      </form>
    </section>
  );
}
function EmployerJobs() {
  const state = useJobsList({ scope: "employer" });
  return (
    <>
      <div className="jobs-section-heading">
        <div>
          <span className="eyebrow">YOUR OPPORTUNITIES</span>
          <h2>Manage your jobs</h2>
        </div>
        <Link className="button" to="/jobs/employer/jobs/new">
          <Plus size={16} />
          Post a job
        </Link>
      </div>
      <LoadState
        state={state}
        empty="Your first role starts here"
        hint="Create a draft, review the details and publish when you’re ready."
      >
        <div className="jobs-card-grid">
          {state.items.map((job) => (
            <JobCard key={job.id} job={job} employer />
          ))}
        </div>
      </LoadState>
      <Pagination state={state} />
    </>
  );
}
const jobDefaults = {
  title: "",
  location: "",
  mode: "Remote",
  employmentType: "Full-time",
  experienceLevel: "Entry",
  skills: "",
  salaryMin: 0,
  salaryMax: 0,
  description: "",
  responsibilities: "",
  requirements: "",
  deadline: "",
  status: "draft",
};
function JobEditor() {
  const { jobId } = useParams(),
    { user } = useSession(),
    state = useJobDocument("jobPosts", jobId),
    company = useJobDocument("jobEmployerProfiles", user.uid),
    navigate = useNavigate(),
    toast = useToast(),
    [error, setError] = useState(""),
    [archiving, setArchiving] = useState(false),
    [confirmArchive, setConfirmArchive] = useState(false);
  const form = useForm({
      resolver: zodResolver(jobSchema),
      defaultValues: jobDefaults,
    }),
    {
      register,
      reset,
      handleSubmit,
      formState: { errors, isDirty, isSubmitting },
    } = form;
  useEffect(() => {
    if (!isDirty)
      reset({
        ...jobDefaults,
        ...(state.item || {}),
        skills: (state.item?.skills || []).join(", "),
      });
  }, [state.item, reset]);
  async function save(job) {
    setError("");
    try {
      const result = await jobsCommand("saveJob", {
        job,
        ...(jobId ? { jobId, expectedVersion: state.item?.version || 0 } : {}),
      });
      toast(
        job.status === "published" ? "Your job is published." : "Job saved.",
      );
      navigate(`/jobs/employer/jobs/${result.id || jobId}/edit`, {
        replace: true,
      });
      reset({ ...job, skills: job.skills.join(", ") });
    } catch (e) {
      setError(messageFor(e));
    }
  }
  async function archive() {
    setArchiving(true);
    setError("");
    try {
      await jobsCommand("archiveJob", {
        jobId,
        expectedVersion: state.item.version,
      });
      toast("Job archived. Its application history is preserved.");
      navigate("/jobs/employer/jobs");
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setArchiving(false);
    }
  }
  if ((jobId && state.loading) || company.loading)
    return (
      <p role="status" className="jobs-empty">
        Loading job workspace…
      </p>
    );
  if (state.error || company.error)
    return <Notice error>{messageFor(state.error || company.error)}</Notice>;
  if (!company.item)
    return (
      <div className="panel jobs-empty">
        <h2>Introduce your company first</h2>
        <p>Save your company profile before creating a role.</p>
        <Link className="button" to="/jobs/employer/settings">
          Complete company profile
        </Link>
      </div>
    );
  if (jobId && (!state.item || state.item.ownerId !== user.uid))
    return (
      <div className="jobs-empty">
        <h2>This job is not available to manage</h2>
        <Link to="/jobs/employer/jobs">Your jobs</Link>
      </div>
    );
  return (
    <section className="panel jobs-profile">
      <div className="jobs-section-heading">
        <div>
          <span className="eyebrow">{company.item.companyName}</span>
          <h2>
            {jobId ? "Edit your opportunity" : "Create a new opportunity"}
          </h2>
        </div>
        {jobId && (
          <Link
            className="text-link"
            to={`/jobs/employer/applicants?job=${jobId}`}
          >
            View applicants
            <Users size={16} />
          </Link>
        )}
      </div>
      <form onSubmit={handleSubmit(save)}>
        <fieldset
          disabled={
            isSubmitting || archiving || state.item?.status === "archived"
          }
        >
          <div className="jobs-form-grid">
            <Field
              label="Job title"
              name="title"
              register={register}
              errors={errors}
              placeholder="e.g. Frontend Developer"
            />
            <Field
              label="City / location"
              name="location"
              register={register}
              errors={errors}
            />
            <Field label="Work mode" name="mode" errors={errors}>
              <select {...register("mode")}>
                {["Remote", "On-site", "Hybrid"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Field>
            <Field
              label="Employment type"
              name="employmentType"
              errors={errors}
            >
              <select {...register("employmentType")}>
                {["Full-time", "Part-time", "Contract"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Field>
            <Field
              label="Experience level"
              name="experienceLevel"
              errors={errors}
            >
              <select {...register("experienceLevel")}>
                {["Entry", "Mid", "Senior"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Field>
            <Field
              label="Skills, separated by commas"
              name="skills"
              register={register}
              errors={errors}
            />
            <Field
              label="Minimum annual salary (₹)"
              name="salaryMin"
              register={register}
              errors={errors}
              type="number"
              min="0"
            />
            <Field
              label="Maximum annual salary (₹)"
              name="salaryMax"
              register={register}
              errors={errors}
              type="number"
              min="0"
            />
            <Field
              label="Application deadline"
              name="deadline"
              register={register}
              errors={errors}
              type="date"
            />
            <Field label="Job status" name="status" errors={errors}>
              <select {...register("status")}>
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="closed">Closed</option>
              </select>
            </Field>
          </div>
          <p className="hint">
            Applications close at 11:59 p.m. India time on the selected date.
          </p>
          <p className="hint">
            Leave both salary values at 0 to show “Salary not disclosed”.
          </p>
          <RichTextField
            label="Job description"
            name="description"
            {...form}
            errors={errors}
          />
          <RichTextField
            label="Responsibilities"
            name="responsibilities"
            {...form}
            errors={errors}
          />
          <RichTextField
            label="Requirements"
            name="requirements"
            {...form}
            errors={errors}
          />
          <Notice error>{error}</Notice>
          <div className="jobs-form-actions">
            <button
              className="button"
              disabled={isSubmitting || (jobId && !isDirty)}
            >
              {isSubmitting ? "Saving…" : "Save job"}
              <Check size={16} />
            </button>
            {jobId && (
              <button
                className="text-link jobs-danger-link"
                type="button"
                onClick={() => setConfirmArchive(true)}
              >
                Archive job
              </button>
            )}
          </div>
          {confirmArchive && (
            <div className="jobs-archive-confirm">
              <p>
                Archive this job? It will leave public listings. Existing
                applications remain available.
              </p>
              <button
                className="button secondary small"
                type="button"
                onClick={() => setConfirmArchive(false)}
              >
                Keep job
              </button>
              <button
                className="button small"
                type="button"
                onClick={archive}
                disabled={archiving}
              >
                {archiving ? "Archiving…" : "Archive job"}
              </button>
            </div>
          )}
        </fieldset>
      </form>
      {state.item?.status === "archived" && (
        <Notice>
          This job is archived. Existing applications remain in your employer
          workspace.
        </Notice>
      )}
    </section>
  );
}
