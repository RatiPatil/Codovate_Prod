# Codovate Jobs

## Agreed architecture and scope

The owner selected Firebase Authentication + Firestore + UploadThing instead of
adding a SQL database and Next.js. This is a jobs-only addition to the existing
React/Vite application. Teams, mentoring, projects, internships, competitions,
and the platform's existing student profiles remain on their existing paths.

The functional reference is [Thapa Technical's job portal](https://github.com/thapatechnical/job-portal-nextjs),
MIT licensed, copyright 2026 Vinod Bahadur Thapa. This module is an original
implementation adapted to Codovate's architecture; no reference credentials,
branding, account data or demo companies are imported. Drizzle Studio is not
file storage, and Drizzle ORM does not manage Firestore, so neither is needed
with the selected Firebase approach.

Existing Firebase Google/email accounts and UIDs are preserved. Firebase handles
password hashing, authentication and persistent browser sessions, including
expiry, revocation and sign-out. This does not introduce a second password store
or promise permanent login. Firebase ID tokens authenticate server commands;
UploadThing secret tokens never enter the frontend bundle.

## Routes

- `/jobs`: employer-posted jobs, title-prefix search, city and work filters.
- `/jobs/:id`: details, save, apply with a saved résumé and cover note.
- `/jobs/applicant`: applicant dashboard and recent applications.
- `/jobs/applicant/profile`: applicant settings, photo, education/experience,
  skills, portfolio and PDF résumé.
- `/jobs/applications`: applications and withdrawal where permitted.
- `/jobs/saved`: privately saved jobs.
- `/jobs/employer`: employer overview.
- `/jobs/employer/settings`: company profile, logo and banner.
- `/jobs/employer/jobs`: draft/published/closed/archived jobs.
- `/jobs/employer/jobs/new` and `/jobs/employer/jobs/:jobId/edit`: create/edit.
- `/jobs/employer/applicants?job=JOB_ID`: received applications and review status.

The main Jobs navigation enters this module. Existing official-website job
listings remain at `/explore?type=job`. The platform's saved-opportunity and
application pages link to the new jobs lists. Employers can complete their
company profile without being forced through student academic onboarding; that
exception applies only to `/jobs` routes.

## Database and authorization

The exact record definitions are in `database/firestore.schema.json`. Collections:

| Collection | Purpose | Browser access |
| --- | --- | --- |
| `jobEmployerProfiles/{uid}` | Company settings and owned image references | Owner/admin |
| `jobApplicantProfiles/{uid}` | Private applicant profile and current résumé ID | Owner/admin |
| `jobPosts/{id}` | Public job projection, ownership, search fields and version | Published posts, owner/admin drafts |
| `jobApplications/{applicantUid}_{jobId}` | Applicant/job/employer and immutable submitted résumé association | Applicant, relevant employer, admin |
| `jobResumes/{id}` | Immutable PDF metadata and private storage key | Owner/admin |
| `jobUploadAssets/{key}` | Verified UploadThing ownership/type/binding | Server only |
| `jobBookmarks/{uid}_{jobId}` | Private saved-job snapshots | Owner |
| `jobRateLimits/{uid}` | Per-account command/upload rate limits | Server only |

All job mutations use authenticated Firebase Functions with strict Zod parsing.
Direct browser writes are denied even for administrators. Company/applicant
settings and job edits use optimistic versions to reject stale-tab overwrites.
IDs, ownership, projections and timestamps are assigned by the server.

An employer can manage their own company/jobs and review only applications for
their jobs. A complete company profile is required to post. Self-service company
profiles are not represented as independently verified companies.

Applying reads the job, applicant, résumé and deterministic application ID in a
transaction. It checks current publication/closing state, résumé ownership and
required profile fields, and rejects duplicate applications and applications to
one's own jobs. Deadline dates close at 11:59 p.m. India time. Archive hides a job
without deleting application history. Replacing a résumé creates a new version;
it does not change the résumé submitted in existing applications.

Public lists use server cursor pagination (20 records per page). Search uses
normalized job-title prefixes; city matches the normalized complete city value.
Work mode, employment type and experience are exact filters applied in the
Firestore query, before pagination. Required combinations of composite indexes
are checked into `firestore.indexes.json`; wait for them to finish building.

## UploadThing and PDF privacy

JPEG, PNG and WebP images are public display assets, up to 4 MB. Résumés are
private PDFs, up to 5 MB. The browser sends its Firebase ID token with the upload
request. The server verifies that identity, enforces limits and records the
verified callback's file key and owner. A user cannot attach another user's
file by supplying a URL or key.

UploadThing must support **private file ACLs** for the configured app. Never
change the résumé route to public-read to work around a provider configuration
error. Uploaded PDFs are checked for their PDF signature before their asset
record is accepted. Résumé download uses a short-lived signed link after checking
that the requester owns the résumé or is the employer for the specific,
non-withdrawn application containing that exact résumé ID. Signed links expire
but remain usable by someone who already obtained the link until expiration.

## First deployment (Windows PowerShell)

Prerequisites: Node 22+, Firebase project access, Firebase billing suitable for
second-generation Functions, restored Firestore quota, and an UploadThing app
with private PDF support. Existing imported students are not re-imported.
Create the UploadThing app and copy its token locally from the dashboard. Do not
paste it into chat, commit it, or place it in a `VITE_` variable.

From the repository root:

```powershell
git pull origin main
npm.cmd run setup
npm.cmd run jobs:setup
npx.cmd --yes firebase-tools@15.34.2 login
npx.cmd --yes firebase-tools@15.34.2 functions:secrets:set UPLOADTHING_TOKEN --project codovate-dev
npm.cmd run jobs:deploy
```

The secret command prompts for the token. `jobs:deploy` builds the frontend,
deploys rules/indexes, deploys the jobs Functions codebase, and only then deploys
Hosting. It stops on failure. `JOBS_UPLOAD_CALLBACK_URL` defaults to
`https://codovate.in/api/jobs-uploads`. If using another host, set this Firebase
Functions parameter to its exact publicly reachable endpoint before deployment.
An HTTPS callback is necessary for UploadThing to confirm completed uploads.

The functions run in `asia-south1`. Hosting routes `/api/jobs-uploads` to
`jobsUploads`, before the existing SPA rewrite. `jobsCommand` and
`jobsResumeDownload` are Firebase callable functions. The ordinary frontend
`npm.cmd run deploy` remains available after the first jobs server deployment;
backend/rules changes should use `jobs:deploy`.

No cloud secret, live Firebase write, paid plan change or production server
deployment is performed by generating this code. Existing Firestore quota
exhaustion must be resolved before real database operations can succeed.

## Local verification

```powershell
npm.cmd --prefix jobs-server test
npm.cmd --prefix jobs-server run check
npm.cmd --prefix frontend test -- src/jobs
node --test scripts/job-portal-schema.test.mjs scripts/deploy-jobs.test.mjs
npm.cmd run build
```

Rules tests use a Firestore emulator and an isolated demo project:
`scripts/test-job-portal-rules.mjs`. Never aim an emulator test at production.
For local app development, set `VITE_USE_EMULATORS=true` in the existing private
frontend environment, start Firebase Auth/Firestore/Functions emulators and
configure a **local** UploadThing secret. Vite proxies `/api/jobs-uploads` to the
Functions emulator on port 5001. Production UploadThing callbacks cannot reach
an arbitrary localhost URL; use UploadThing's supported development mode and
verify callback delivery in a controlled development setup.

## Deployment acceptance checks

1. Existing student Google/email login still works; jobs use the same UID.
2. A fresh employer can save company settings, upload/change/remove images,
   create a draft, publish a job and edit it in a later session.
3. Guest filters work across pages; drafts/private records are inaccessible.
4. An applicant saves their profile and private PDF, applies once and sees the
   application; a duplicate click cannot create another record.
5. The owning employer can read the submitted résumé and update status; a
   different employer cannot access either the application or PDF.
6. Replacing a résumé leaves an earlier application's résumé unchanged.
7. Archiving the job preserves application history and blocks new applications.
8. Quota/network failures show service errors instead of a false empty directory
   or a success toast.

Unconfigured UploadThing and real provider upload/download behavior require an
operator acceptance check with the deployed secret. No fake uploads or demo
applicants stand in for this check.

## Data backend update

The jobs API and upload metadata now use Supabase PostgreSQL. Follow [fresh Supabase setup](SUPABASE_DATA.md) and use `npm run data:deploy` to deploy the PostgreSQL-backed API before Hosting. Earlier Firestore rule/index deployment steps below apply to the previous backend. Firebase authentication and UploadThing remain.
