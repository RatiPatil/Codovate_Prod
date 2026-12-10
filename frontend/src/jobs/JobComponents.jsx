import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  BriefcaseBusiness,
  MapPin,
  ArrowUpRight,
  Upload,
  X,
  FileText,
  Bold,
  List,
} from "lucide-react";
import { uploadJobFile } from "./jobsApi";
import { jobDate, messageFor } from "./jobForms";

export function Notice({ children, error = false }) {
  return children ? (
    <p
      className={`jobs-notice ${error ? "jobs-error" : ""}`}
      role={error ? "alert" : "status"}
    >
      {children}
    </p>
  ) : null;
}
export function LoadState({
  state,
  children,
  empty = "No results yet",
  hint = "New opportunities will appear here when they are available.",
}) {
  if (state.loading)
    return (
      <div className="jobs-empty" role="status">
        Loading…
      </div>
    );
  if (state.error)
    return (
      <div className="jobs-empty">
        <Notice error>{messageFor(state.error)}</Notice>
        {state.refresh && (
          <button className="button secondary" onClick={state.refresh}>
            Try again
          </button>
        )}
      </div>
    );
  if (!state.items?.length)
    return (
      <div className="jobs-empty">
        <BriefcaseBusiness size={28} />
        <h2>{empty}</h2>
        <p>{hint}</p>
      </div>
    );
  return children;
}
export function Pagination({ state }) {
  if (!state.hasNext && !state.hasPrevious) return null;
  return (
    <nav className="jobs-pagination" aria-label="Jobs pagination">
      <button
        className="button secondary small"
        disabled={!state.hasPrevious || state.loading}
        onClick={state.previous}
      >
        Previous
      </button>
      <span aria-live="polite">Page {state.page || 1}</span>
      <button
        className="button secondary small"
        disabled={!state.hasNext || state.loading}
        onClick={state.next}
      >
        Next
      </button>
    </nav>
  );
}
export function Field({ label, name, errors, register, children, ...props }) {
  const error = errors?.[name]?.message;
  return (
    <label className={`jobs-field ${props.className || ""}`}>
      <span>{label}</span>
      {children || (
        <input
          {...register(name)}
          {...props}
          aria-invalid={!!error}
          aria-describedby={error ? `jobs-${name}-error` : undefined}
        />
      )}
      {error && (
        <small id={`jobs-${name}-error`} className="jobs-field-error">
          {error}
        </small>
      )}
    </label>
  );
}
export function RichTextField({
  label,
  name,
  register,
  errors,
  getValues,
  setValue,
}) {
  const input = useRef();
  const { ref, ...registration } = register(name);
  function format(mark) {
    const node = input.current,
      value = getValues(name) || "",
      start = node.selectionStart,
      end = node.selectionEnd;
    const selected = value.slice(start, end);
    const text =
      mark === "bold"
        ? `**${selected || "bold text"}**`
        : (selected || "List item")
            .split("\n")
            .map((line) => `- ${line}`)
            .join("\n");
    setValue(name, value.slice(0, start) + text + value.slice(end), {
      shouldDirty: true,
      shouldValidate: true,
    });
    node.focus();
  }
  return (
    <div className="jobs-rich-field">
      <span>{label}</span>
      <div className="jobs-rich-toolbar">
        <button
          type="button"
          onClick={() => format("bold")}
          aria-label={`Bold text in ${label}`}
        >
          <Bold size={16} />
        </button>
        <button
          type="button"
          onClick={() => format("list")}
          aria-label={`Add list to ${label}`}
        >
          <List size={16} />
        </button>
        <small>Use **bold** and - lists</small>
      </div>
      <textarea
        id={`job-${name}`}
        aria-label={label}
        aria-invalid={!!errors?.[name]}
        {...registration}
        ref={(node) => {
          ref(node);
          input.current = node;
        }}
        rows={6}
      />
      {errors?.[name] && (
        <small className="jobs-field-error">{errors[name].message}</small>
      )}
    </div>
  );
}
export function SafeRichText({ text }) {
  return (
    <div className="jobs-rich-copy">
      {String(text || "")
        .split("\n")
        .map((line, i) => {
          const parts = line
            .replace(/^-\s/, "")
            .split(/(\*\*[^*]+\*\*)/g)
            .map((part, n) =>
              part.startsWith("**") && part.endsWith("**") ? (
                <strong key={n}>{part.slice(2, -2)}</strong>
              ) : (
                part
              ),
            );
          return line.startsWith("- ") ? (
            <div className="jobs-bullet" key={i}>
              <span aria-hidden="true">•</span>
              <span>{parts}</span>
            </div>
          ) : (
            <p key={i}>{parts.length ? parts : <br />}</p>
          );
        })}
    </div>
  );
}
export function AssetUpload({
  kind,
  label,
  initialUrl = "",
  initialName = "",
  onChange,
  disabled = false,
  onBusyChange = () => {},
}) {
  const input = useRef(),
    previewUrl = useRef("");
  const [preview, setPreview] = useState(initialUrl),
    [name, setName] = useState(initialName),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(0),
    [error, setError] = useState(""),
    [dragging, setDragging] = useState(false);
  useEffect(() => {
    setPreview(initialUrl);
    setName(initialName);
  }, [initialUrl, initialName]);
  useEffect(
    () => () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    [],
  );
  async function choose(file) {
    if (!file || busy || disabled) return;
    const pdf = kind === "resume";
    if (
      !(pdf
        ? file.type === "application/pdf"
        : ["image/png", "image/jpeg", "image/webp"].includes(file.type)) ||
      file.size > (pdf ? 5 : 4) * 1024 * 1024
    ) {
      setError(
        pdf
          ? "Choose a PDF up to 5 MB."
          : "Choose a JPG, PNG or WebP image up to 4 MB.",
      );
      return;
    }
    setBusy(true);
    onBusyChange(true);
    setError("");
    setProgress(0);
    try {
      const result = await uploadJobFile(kind, file, setProgress);
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
      previewUrl.current = pdf ? "" : URL.createObjectURL(file);
      setPreview(previewUrl.current);
      setName(file.name);
      onChange(result.assetId);
    } catch (error) {
      setError(messageFor(error));
    } finally {
      setBusy(false);
      onBusyChange(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div
      className={`jobs-upload-field ${kind === "banner" ? "jobs-banner-upload" : ""}`}
    >
      <span>{label}</span>
      <div
        className={`jobs-upload ${dragging ? "is-dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy && !disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          choose(e.dataTransfer.files[0]);
        }}
      >
        {preview ? (
          <img src={preview} alt={`${label} preview`} />
        ) : kind === "resume" ? (
          <FileText size={25} />
        ) : (
          <Upload size={25} />
        )}
        <div>
          <strong>
            {name ||
              (kind === "resume"
                ? "Drop your résumé PDF here"
                : "Drop an image here")}
          </strong>
          <p>
            {kind === "resume"
              ? "PDF · up to 5 MB · private"
              : "JPG, PNG or WebP · up to 4 MB"}
          </p>
          <button
            type="button"
            className="text-link"
            disabled={busy || disabled}
            onClick={() => input.current?.click()}
          >
            {busy
              ? `Uploading ${Math.round(progress)}%…`
              : name || preview
                ? "Change file"
                : "Choose file"}
          </button>
        </div>
        {kind !== "resume" && (name || preview) && (
          <button
            className="jobs-icon-button"
            type="button"
            aria-label={`Remove ${label}`}
            disabled={busy || disabled}
            onClick={() => {
              setName("");
              setPreview("");
              onChange("");
            }}
          >
            <X size={17} />
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept={
            kind === "resume"
              ? "application/pdf"
              : "image/jpeg,image/png,image/webp"
          }
          onChange={(e) => choose(e.target.files[0])}
          hidden
        />
      </div>
      {busy && (
        <progress
          max="100"
          value={progress}
          aria-label={`${label} upload progress`}
        />
      )}
      <Notice error>{error}</Notice>
    </div>
  );
}
export function JobCard({ job, employer = false }) {
  const closesAt =
    job.closesAt?.toMillis?.() ||
    (job.closesAt?.seconds
      ? job.closesAt.seconds * 1000
      : new Date(`${job.deadline}T23:59:59.999+05:30`).getTime());
  const closed = job.status !== "published" || closesAt < Date.now();
  return (
    <article className="jobs-card">
      <div className="jobs-card-brand">
        {job.logoUrl ? (
          <img src={job.logoUrl} alt="" />
        ) : (
          <span>
            <BriefcaseBusiness size={22} />
          </span>
        )}
        <div>
          <p>{job.companyName}</p>
          <h2>
            <Link to={`/jobs/${job.id}`}>{job.title}</Link>
          </h2>
        </div>
        {(employer || closed) && (
          <span className={`jobs-status status-${job.status}`}>
            {employer ? job.status : "Applications closed"}
          </span>
        )}
      </div>
      <div className="jobs-card-meta">
        <span>
          <MapPin size={14} />
          {job.location}
        </span>
        <span>{job.mode}</span>
        <span>{job.employmentType}</span>
        <span>{job.experienceLevel}</span>
      </div>
      <p className="jobs-card-deadline">
        Apply by {jobDate(job.deadline)} · India time
      </p>
      <p className="jobs-card-description">
        {String(job.description || "")
          .replace(/\*\*/g, "")
          .slice(0, 180)}
        {job.description?.length > 180 ? "…" : ""}
      </p>
      <div className="jobs-skills">
        {job.skills?.slice(0, 5).map((skill) => (
          <span key={skill}>{skill}</span>
        ))}
      </div>
      <div className="jobs-card-footer">
        <strong>
          {job.salaryMax
            ? `₹${Number(job.salaryMin).toLocaleString("en-IN")} – ₹${Number(job.salaryMax).toLocaleString("en-IN")} / year`
            : "Salary not disclosed"}
        </strong>
        <Link
          to={
            employer ? `/jobs/employer/jobs/${job.id}/edit` : `/jobs/${job.id}`
          }
          className="text-link"
        >
          {employer ? "Manage job" : "View role"}
          <ArrowUpRight size={15} />
        </Link>
      </div>
    </article>
  );
}
