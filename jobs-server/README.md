# Codovate jobs server

Firebase Functions v2, Firebase Authentication, Firestore, UploadThing and Zod.
This code runs only on a trusted server. Existing Codovate users keep their
Firebase identities; passwords and provider sessions are handled by Firebase
Authentication, not copied into job profiles.

## Configure and deploy

Install with `npm --prefix jobs-server ci` from the repository root. Firebase
Functions uses Node 22; use that runtime locally for parity.

Set the **UPLOADTHING_TOKEN** Firebase secret for the intended project through
Firebase CLI Secret Manager integration. Do not put it in frontend environment
variables or commit it. Enable **private ACLs** in the UploadThing application.
Private PDFs fail closed if that capability is unavailable; there is no public
résumé fallback. JPEG, PNG and WebP profile images are public.

The nonsecret `JOBS_UPLOAD_CALLBACK_URL` Firebase parameter defaults to
`https://codovate.in/api/jobs-uploads`. UploadThing needs a reachable HTTPS URL
for signed upload-completion callbacks. Configure this value if deploying on a
different host. Firebase Hosting must rewrite `/api/jobs-uploads` and its child
paths to `jobsUploads` in `asia-south1`, before the SPA fallback rewrite.

Exports are `jobsCommand`, `jobsResumeDownload`, and `jobsUploads`, all in
`asia-south1`. Functions requires an appropriately configured billing account;
Firestore quotas and UploadThing storage/ACL capabilities must be available.
Deployments and live credentials are not part of unit tests.

## API and access

`jobsCommand` is a Firebase callable receiving `{action, ...values}`. Supported
actions: `saveEmployerProfile`, `saveApplicantProfile`, `saveJob`, `archiveJob`,
`saveJobBookmark`, `apply`, `reviewApplication`, `withdrawApplication`,
`saveProfileMedia`, `savePlatformResume`, `applyPlatformOpportunity`.
Every action verifies the current account, token revocation and a per-user
30-request/minute rate limit, then validates a strict Zod object. Mutation tests
exercise the actual transaction service. Updates must include the current
`expectedVersion`; stale edits fail instead of silently overwriting another tab.

Upload routes: `employerLogo`, `employerBanner`, `applicantAvatar`,
`profileAvatar`, `profileBanner` (one image,
4 MB), `resume` (one private PDF, 5 MB). Send a current Firebase ID token in an
Authorization Bearer header. UploadThing verifies callback signatures. The PDF
callback verifies `%PDF-` file magic before writing trusted upload metadata.
Images return `{assetId,url}`; PDFs return only `{assetId}`. Uploaded assets are
owned by the authenticated UID. Forms cannot bind another account's assets or
substitute arbitrary client URLs.

Applicant saves can atomically create three records: applicant profile,
immutable résumé version, and the upload asset binding. New résumé versions
never replace the file referenced by a past application. Job/application IDs,
ownership and creation timestamps cannot be reassigned through form data.
Application creation uses a deterministic UID/job ID transaction so concurrent
submissions cannot create duplicates. Deadlines close at the end of the chosen
date in India Standard Time. Archiving a job preserves its application history.

`jobsResumeDownload({resumeId,applicationId?})` returns a two-minute signed URL
only to its owner, or the employer on that exact non-withdrawn application. No
private file URL is persisted in public records. Shared, already-issued signed
URLs remain usable for their short TTL; storage access is not instantaneously
revocable during that window.

The main My profile page uses `saveProfileMedia` for owned uploaded avatar/banner
changes. Omitted media fields preserve existing assets, including legacy Google
photos; an explicit empty asset key removes the selected image. Photo changes
preserve teammate achievements/interests and update only existing discovery
details where sharing is enabled. Canonical discovery preferences take precedence
over legacy imported profile flags. This operation does not publish missing cards
or reactivate profiles that opted out. Optimistic `expectedMediaVersion` prevents
stale tabs from overwriting media changes.

`savePlatformResume` saves either a new owned private PDF asset or a validated
HTTPS résumé link into `users/{uid}`, with `expectedResumeVersion` protection.
PDF saves create immutable private `jobResumes` metadata and bind the upload in
the same transaction; neither a public PDF URL nor file key goes into the user
profile. `applyPlatformOpportunity` lets existing internal opportunities snapshot
the current owned private résumé without weakening browser Firestore rules.
Those application downloads use `applicationSource: "platform"` and the exact
legacy application ID. The server checks the reviewer's current Firebase admin
claim and résumé/applicant association. Client-supplied administrator flags are
rejected, and jobs employer access does not grant platform reviewer access.

## Verification

```sh
npm --prefix jobs-server test
npm --prefix jobs-server run check
```

Tests use synthetic local data and synthetic UploadThing signing keys. They
verify transaction behavior, ownership and role boundaries, upload constraints,
signature rejection, private PDF metadata, optimistic edits and résumé history.
The SDK integration tests start a local HTTP server and intercept every vendor
request; they neither require nor use production credentials.
