import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Trash2, Check, X, Upload } from "lucide-react";
import { completion } from "./domain";
import "./profileMedia.css";

function imageUrl(value) {
  try {
    return new URL(value).protocol === "https:" ? value : "";
  } catch {
    return "";
  }
}
const emptyDraft = () => ({ photo: null, banner: null });
function mediaError(error) {
  const code = String(error?.code || "");
  if (/resource-exhausted|quota/i.test(code))
    return "The profile service has reached its usage limit. Please try again later.";
  if (/unavailable|network|deadline-exceeded/i.test(code))
    return "Your images could not be saved. Check your connection and retry.";
  if (/functions\/(internal|unknown)/.test(code))
    return "The profile image service is not available yet. Please try again later.";
  return (
    error?.message || "Could not update your profile images. Please try again."
  );
}

export default function ProfileMedia({ user, profile, admin = false }) {
  const [draft, setDraft] = useState(emptyDraft),
    [upload, setUpload] = useState(null),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [drag, setDrag] = useState("");
  const photoInput = useRef(),
    bannerInput = useRef(),
    generation = useRef(0),
    pending = useRef(false),
    uidRef = useRef(user?.uid),
    previews = useRef([]),
    mediaVersion = useRef(profile?.mediaVersion || 0);
  const dirty = draft.photo !== null || draft.banner !== null;
  const busy = !!upload || saving;
  const name = profile?.name || user?.displayName || "Complete your profile";
  const basePhoto = imageUrl(
    Object.prototype.hasOwnProperty.call(profile || {}, "photoUrl")
      ? profile.photoUrl
      : profile?.teammateCard?.photoUrl || user?.photoURL || "",
  );
  const baseBanner = imageUrl(profile?.bannerUrl || "");
  const photo = draft.photo !== null ? draft.photo.url : basePhoto;
  const banner = draft.banner !== null ? draft.banner.url : baseBanner;
  const percent = completion(profile);
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || "")
    .join("")
    .toUpperCase();

  useEffect(() => {
    if (!dirty && !busy) mediaVersion.current = profile?.mediaVersion || 0;
  }, [profile?.mediaVersion, dirty, busy]);
  useEffect(() => {
    uidRef.current = user?.uid;
    generation.current++;
    pending.current = false;
    setDraft(emptyDraft());
    setUpload(null);
    setSaving(false);
    setError("");
    setMessage("");
    mediaVersion.current = profile?.mediaVersion || 0;
  }, [user?.uid]);
  useEffect(
    () => () => {
      generation.current++;
      previews.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );

  async function choose(kind, file) {
    if (!file || pending.current || !user?.uid) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      !file.size ||
      file.size > 4 * 1024 * 1024
    ) {
      setError("Choose a JPG, PNG or WebP image up to 4 MB.");
      return;
    }
    const operation = ++generation.current,
      owner = user.uid;
    pending.current = true;
    setError("");
    setMessage("");
    setDrag("");
    setUpload({ kind, progress: 0 });
    try {
      const { uploadJobFile } = await import("./jobs/jobsApi");
      if (operation !== generation.current || uidRef.current !== owner) return;
      const result = await uploadJobFile(
        kind === "photo" ? "profilePhoto" : "profileBanner",
        file,
        (progress) => {
          if (operation === generation.current && uidRef.current === owner)
            setUpload({ kind, progress });
        },
      );
      if (operation !== generation.current || uidRef.current !== owner) return;
      const url = URL.createObjectURL(file);
      previews.current.push(url);
      setDraft((current) => ({
        ...current,
        [kind]: { assetId: result.assetId, url },
      }));
    } catch (failure) {
      if (operation === generation.current && uidRef.current === owner)
        setError(mediaError(failure));
    } finally {
      if (operation === generation.current && uidRef.current === owner) {
        pending.current = false;
        setUpload(null);
      }
      if (photoInput.current) photoInput.current.value = "";
      if (bannerInput.current) bannerInput.current.value = "";
    }
  }
  function cancel() {
    if (saving) return;
    generation.current++;
    pending.current = false;
    setUpload(null);
    setDraft(emptyDraft());
    setError("");
    setMessage("");
    setDrag("");
  }
  function remove(kind) {
    if (busy) return;
    setDraft((current) => ({ ...current, [kind]: { assetId: "", url: "" } }));
    setError("");
    setMessage("");
  }
  async function save(event) {
    event.preventDefault();
    if (!dirty || pending.current || !user?.uid) return;
    const operation = ++generation.current,
      owner = user.uid;
    pending.current = true;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const { jobsCommand } = await import("./jobs/jobsApi");
      if (operation !== generation.current || uidRef.current !== owner) return;
      await jobsCommand("saveProfileMedia", {
        ...(draft.photo !== null ? { photoAssetId: draft.photo.assetId } : {}),
        ...(draft.banner !== null
          ? { bannerAssetId: draft.banner.assetId }
          : {}),
        expectedMediaVersion: mediaVersion.current,
      });
      if (operation !== generation.current || uidRef.current !== owner) return;
      setDraft(emptyDraft());
      setMessage("Your profile images have been saved.");
    } catch (failure) {
      if (operation === generation.current && uidRef.current === owner)
        setError(mediaError(failure));
    } finally {
      if (operation === generation.current && uidRef.current === owner) {
        pending.current = false;
        setSaving(false);
      }
    }
  }
  function dragProps(kind) {
    return {
      onDragOver(event) {
        event.preventDefault();
        if (!busy) setDrag(kind);
      },
      onDragLeave() {
        setDrag("");
      },
      onDrop(event) {
        event.preventDefault();
        setDrag("");
        choose(kind, event.dataTransfer.files?.[0]);
      },
    };
  }

  return (
    <section className="profile-media" aria-label="Profile photo and cover">
      <div
        className={`profile-media-cover ${drag === "banner" ? "is-dragging" : ""}`}
        {...dragProps("banner")}
      >
        {banner && (
          <img src={banner} alt="" className="profile-media-cover-image" />
        )}
        <div className="profile-media-cover-decoration" aria-hidden="true" />
        <div className="profile-media-cover-actions">
          {banner && (
            <button
              className="profile-media-cover-button profile-media-remove"
              type="button"
              disabled={busy}
              onClick={() => remove("banner")}
              aria-label="Remove cover image"
            >
              <Trash2 size={15} />
            </button>
          )}
          <button
            className="profile-media-cover-button"
            type="button"
            disabled={busy}
            onClick={() => bannerInput.current?.click()}
          >
            <ImagePlus size={15} />
            {banner ? "Change cover" : "Add cover"}
          </button>
        </div>
        {drag === "banner" && (
          <div className="profile-media-drop-hint">
            <Upload size={22} />
            Drop your cover image here
          </div>
        )}
      </div>
      <div className="profile-media-body">
        <div
          className={`profile-media-avatar ${drag === "photo" ? "is-dragging" : ""}`}
          {...dragProps("photo")}
        >
          {photo ? (
            <img src={photo} alt={`${name} profile photo`} />
          ) : (
            <span aria-hidden="true">{initials}</span>
          )}
          <button
            className="profile-media-camera"
            type="button"
            disabled={busy}
            onClick={() => photoInput.current?.click()}
            aria-label={photo ? "Change profile photo" : "Add profile photo"}
          >
            <Camera size={16} />
          </button>
        </div>
        <div className="profile-media-identity">
          <span className="profile-media-role">
            {admin ? "Administrator" : "Student"}
          </span>
          <h2>{name.toUpperCase()}</h2>
          {profile?.careerPreferences?.desiredRole && (
            <p className="profile-media-headline">
              {profile.careerPreferences.desiredRole}
            </p>
          )}
          <p className="profile-media-email">{user?.email}</p>
          {(profile?.degree || profile?.college) && (
            <p className="profile-media-academic">
              {[profile.degree, profile.college].filter(Boolean).join(" · ")}
            </p>
          )}
          {photo && (
            <button
              type="button"
              className="profile-media-remove-photo"
              disabled={busy}
              onClick={() => remove("photo")}
            >
              Remove photo
            </button>
          )}
        </div>
        <div className="profile-media-completion">
          <strong>{percent}% complete</strong>
          <progress value={percent} max={100} aria-label="Profile completion" />
          <span>Your story, in one place.</span>
        </div>
      </div>
      <input
        ref={photoInput}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        aria-label="Choose profile photo"
        onChange={(event) => choose("photo", event.target.files?.[0])}
      />
      <input
        ref={bannerInput}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        aria-label="Choose cover image"
        onChange={(event) => choose("banner", event.target.files?.[0])}
      />
      {(dirty || busy || error || message) && (
        <form className="profile-media-save" onSubmit={save}>
          {upload && (
            <div className="profile-media-progress" role="status">
              <span>
                Uploading{" "}
                {upload.kind === "photo" ? "profile photo" : "cover image"}…{" "}
                {Math.round(upload.progress)}%
              </span>
              <progress
                value={upload.progress}
                max={100}
                aria-label="Image upload progress"
              />
            </div>
          )}
          {error && (
            <p className="profile-media-error" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="profile-media-success" role="status">
              <Check size={15} />
              {message}
            </p>
          )}
          {(dirty || busy) && (
            <div className="profile-media-save-actions">
              <button
                className="button small"
                type="submit"
                disabled={busy || !dirty}
              >
                {saving
                  ? "Saving…"
                  : upload
                    ? "Uploading…"
                    : "Save profile images"}
                <Check size={15} />
              </button>
              <button
                className="profile-media-cancel"
                type="button"
                disabled={saving}
                onClick={cancel}
              >
                <X size={15} />
                Cancel changes
              </button>
              <small>JPG, PNG or WebP · up to 4 MB</small>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
