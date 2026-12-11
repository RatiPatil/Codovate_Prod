# UploadThing on My profile

The platform's `/profile` page uses UploadThing for new profile photos, banner
images and PDF résumé uploads. It shares the authenticated UploadThing service
introduced for Codovate Jobs; it does not upload new files to Firebase Storage.

- Profile photos and banners: JPEG/PNG/WebP, up to 4 MB, preview and progress,
  change/remove controls, and a separate save action. Owner-verified asset keys
  and image URLs are saved to the private user profile by a server transaction.
- Private résumé PDFs: up to 5 MB, PDF signature verified, immutable file metadata,
  owner binding and current résumé reference saved transactionally. No permanent
  public PDF URL is stored on the user or application.
- Profile photos follow existing discovery sharing preferences. A media update
  does not create a public card, turn discovery on, or publish a private banner.
- Existing HTTPS résumé links and previously saved Firebase PDF paths remain
  readable, including historical applications. Saving a new UploadThing PDF
  clears the old current résumé link/path while retaining prior résumé versions.
- Main-platform applications snapshot the submitted private résumé ID in a
  server transaction. Only its owner or an administrator reviewing that exact
  application can obtain a short-lived signed download URL. A jobs employer
  does not gain access to main-platform applications.

Firebase Authentication still supplies the identity; Firebase Storage is not
required for new uploads. Firestore stores metadata and permissions, while
UploadThing stores the file bytes. Available Firestore quota is still required
for verifying ownership and saving metadata. This does not bypass an exhausted
Firestore quota.

## Activate on the existing project

Create an UploadThing app with private PDF access enabled. From the repository
root in PowerShell:

```powershell
git pull origin main
npm.cmd run setup
npm.cmd run jobs:setup
npx.cmd --yes firebase-tools@15.34.2 functions:secrets:set UPLOADTHING_TOKEN --project codovate-dev
npm.cmd run jobs:deploy
```

Enter the token locally at the prompt, never in chat or frontend environment
variables. If the same app token was already configured for Jobs, it need not be
set again; deploy the updated functions, rules and frontend with `jobs:deploy`.
The ordinary frontend deploy alone does not update server upload routes.
Firebase Functions requires an appropriate billing plan. The callback URL defaults
to `https://codovate.in/api/jobs-uploads`.

The integration is tested with synthetic files and provider callbacks. A real
upload/download acceptance check requires the deployed functions and secret.
See [JOBS_MODULE.md](./JOBS_MODULE.md) for the shared service deployment details.

## Data backend update

Profile and UploadThing metadata now use the PostgreSQL API. Firebase Storage file paths are not read in the fresh-data configuration. Follow [Supabase setup](SUPABASE_DATA.md) for the required database/API deployment.

## Render cross-origin uploads

The UploadThing v7 client sends `b3` and `traceparent` tracing headers with its upload event requests. The Render API must include both in `Access-Control-Allow-Headers`, alongside Authorization, Content-Type and the UploadThing package/version headers. Missing either causes the browser to block the request before Firebase authentication or the UploadThing callback runs, producing “Failed to report event "upload" to UploadThing server”. This fix is in the Node API; it does not require a frontend build or a SQL migration.

The file flow remains UploadThing bytes → verified callback → PostgreSQL metadata → owned profile binding. `profiles.data.photoUrl` and `bannerUrl` store the public UploadThing URL strings. Private PDFs use a `fileKey` string in `job_resumes.data` and a `resumeId` reference on the profile; authorized downloads get short-lived signed URLs. No file bytes or expiring signed URLs are stored as profile photos or résumé metadata.
