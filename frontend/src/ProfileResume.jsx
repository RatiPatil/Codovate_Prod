import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check } from "lucide-react";
import { saveResume, resumeDownloadUrl, resumeError } from "./resumeData";
export default function ProfileResume({ user, profile }) {
  const [url, setUrl] = useState(profile?.resumeUrl || "");
  const [busy, setBusy] = useState(false),
    [opening, setOpening] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const locked = useRef(false),
    dirty = useRef(false);
  useEffect(() => {
    if (!dirty.current) setUrl(profile?.resumeUrl || "");
  }, [profile?.resumeUrl]);
  async function save(e) {
    e.preventDefault();
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await saveResume(
        user.uid,
        { mode: "link", url, expectedResumeVersion: profile?.resumeVersion || 0 },
      );
      dirty.current = false;
      setUrl(result.resumeUrl || "");
      setMessage("Your résumé link has been saved to your profile.");
    } catch (e) {
      setError(resumeError(e));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function open() {
    setError("");
    setOpening(true);
    const popup = window.open("about:blank", "_blank");
    if (popup) popup.opener = null;
    try {
      const link = await resumeDownloadUrl(profile);
      if (!popup)
        throw new Error(
          "Allow pop-ups to view your saved résumé, then try again.",
        );
      popup.location.href = link;
    } catch (e) {
      popup?.close();
      setError(resumeError(e));
    } finally {
      setOpening(false);
    }
  }
  return (
    <section className="panel profile-resume" aria-label="Your résumé">
      <h2>Your résumé</h2>
      <p className="hint">
        Add your résumé link for applications.
      </p>
      {(profile?.resumeId || profile?.resumePath || profile?.resumeUrl) && (
        <div className="resume-saved-state">
          <Check size={16} />
          <span>
            {profile.resumeUrl ? "Saved résumé link" : "Saved PDF résumé"}
          </span>
          <button
            type="button"
            className="text-link"
            onClick={open}
            disabled={opening || busy}
          >
            {opening ? "Opening…" : "View current résumé"}
            <ArrowUpRight size={15} />
          </button>
        </div>
      )}
      <form onSubmit={save}>
        <fieldset disabled={busy}>
          <label>
            HTTPS résumé link
            <input
              type="url"
              pattern="https://.*"
              maxLength={500}
              required
              value={url}
              onChange={(e) => {
                dirty.current = true;
                setUrl(e.target.value);
                setError("");
                setMessage("");
              }}
              placeholder="https://…"
            />
          </label>
          <p className="hint">
            Paste the sharing link to your résumé from Google Drive, OneDrive or
            another file provider. Allow reviewers to open the file.
          </p>
          <button className="button">
            {busy ? "Saving résumé…" : "Save résumé"}
            <Check size={16} />
          </button>
        </fieldset>
      </form>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="notice success" role="status">
          {message}
        </p>
      )}
    </section>
  );
}
