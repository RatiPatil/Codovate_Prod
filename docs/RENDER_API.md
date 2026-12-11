# Activate the Supabase API on Render

The Supabase schema was applied successfully on the operator PC. Firebase Functions deployment then stopped because Google Cloud billing was not open. Use this path to host the API on Render without deploying Firebase Functions or using Secret Manager. Firebase authentication accounts and UIDs remain in their existing project.

## 1. View the existing tables

In Supabase's schema dropdown, change **public → codovate**. The `public` schema can be empty: the application tables were created in the private `codovate` schema. Do not move them to `public` or grant browser roles access. All application fields remain in the JSONB `data` column of their respective tables.

## 2. Prepare the three private server settings locally

For a guided option, download `docs/Create-Render-File.html` from this repository and open the downloaded file directly in Chrome. It explains how to obtain the Firebase service-account JSON and UploadThing server token, lets you choose the JSON/certificate files, and asks for the database password and token. Click **Create and download codovate-render.env**, then select that downloaded file in Render's **Add from .env → Choose a file** dialog. The helper sends no network requests and stores no entries in browser storage. It contains no built-in credentials. Keep the generated file private.

The helper requires your own account credentials; it cannot create Firebase private keys or UploadThing tokens on your behalf. The PowerShell alternative follows below.

The UploadThing app needs a plan with **private-file support** for résumés; the free plan rejects private PDFs. In the app's Settings, also enable **Allow Overriding ACL**. Codovate uses public images and private résumé PDFs through different file routes; see [profile upload setup](PROFILE_UPLOADTHING.md). Both requirements apply in addition to a valid server token.

Download a Firebase Admin service-account JSON file for **codovate-dev** from [Firebase service accounts](https://console.firebase.google.com/project/codovate-dev/settings/serviceaccounts/adminsdk). Keep it in Downloads, outside the repository. The server uses this credential only to verify Firebase tokens, revoked/disabled status and trusted roles; it does not transfer or create authentication accounts. A dedicated service account with Firebase Authentication Viewer permissions is sufficient for the auth reads, if you manage service-account roles separately.

Have the existing Supabase database password, downloaded `prod-ca-2021.crt`, and the UploadThing **server token** ready. Paste this single PowerShell command. It asks for sensitive values with masked input and writes an ignored private file on your PC; it does not send values to chat or Firebase Secret Manager:

```powershell
& { $ErrorActionPreference = "Stop"; Set-Location "C:\Users\Vivek1999\Desktop\Codovate-Fresh"; git pull --ff-only; if ($LASTEXITCODE -ne 0) { throw "Git update failed." }; $env:PGHOST = "aws-1-ap-south-1.pooler.supabase.com"; $env:PGPORT = "5432"; $env:PGDATABASE = "postgres"; $env:PGUSER = "postgres.ejquyezrtsxjgqddluda"; $env:PGSSLROOTCERT = "$env:USERPROFILE\Downloads\prod-ca-2021.crt"; $env:GOOGLE_APPLICATION_CREDENTIALS = (Read-Host "Full path of downloaded Firebase service-account JSON").Trim('"'); $env:PGPASSWORD = ([System.Net.NetworkCredential]::new("", (Read-Host "Supabase database password" -AsSecureString))).Password; $env:UPLOADTHING_TOKEN = ([System.Net.NetworkCredential]::new("", (Read-Host "UploadThing server token" -AsSecureString))).Password; try { npm.cmd run data:render:env; if ($LASTEXITCODE -ne 0) { throw "Private environment file could not be prepared." }; code "jobs-server/.env.render.local" } finally { Remove-Item Env:PGPASSWORD,Env:UPLOADTHING_TOKEN -ErrorAction SilentlyContinue } }
```

The generated `jobs-server/.env.render.local` contains three lines. Keep the file private. Copy the value after `=` from each line to the matching Render setting in the next step, preserving the entire JSON on its single line:

| Render variable | Contains |
| --- | --- |
| `CODOVATE_POSTGRES_CONFIG` | PostgreSQL connection settings and CA certificate contents |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Firebase service-account JSON |
| `UPLOADTHING_TOKEN` | UploadThing server token |

## 3. Create the API service

Open [Deploy Codovate API on Render](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2FRatiPatil%2FCodovate_Prod). Sign in to your Render account and authorize access to this repository if requested.

The checked-in `render.yaml` creates a **free Node web service**, named `codovate-api`, in Singapore. It builds only `jobs-server`. Render prompts for the three private variables above. Do not paste their values into chat or GitHub. Enter them in Render and deploy the Blueprint.

If you create a Web Service manually instead, use:

- Root directory: `jobs-server`
- Runtime: Node, version `22`
- Build command: `npm ci --omit=dev`
- Start command: `npm start`
- Health check: `/health`
- Plan: Free
- Set the three private values, plus `FIREBASE_PROJECT_ID=codovate-dev` and `ALLOWED_ORIGINS=https://codovate.in,https://www.codovate.in,https://codovate-dev.web.app,https://codovate-dev.firebaseapp.com`.

The UploadThing callback URL is derived from Render's actual `RENDER_EXTERNAL_URL`; there is no example hostname to replace. Public image routes and private PDF routes retain their existing UploadThing policies. The health check returns 503 until all PostgreSQL tables are reachable; a ready response contains `service: codovate-application-api`, `apiVersion: 1`, `ready: true`, without private account or database details.

Wait until Render reports **Live**. Copy the assigned public URL, for example `https://YOUR-SERVICE.onrender.com`. The actual URL may include a suffix; use the URL Render gives you.

The free plan sleeps after idle periods and can take about a minute to wake. The app reports a starting/unavailable API and permits retry; writes are not automatically repeated after ambiguous timeouts. Select an appropriate paid plan yourself if you need continuous availability.

## 4. Release the website only after the API is ready

In PowerShell, replace the URL below with the actual Render URL:

```powershell
cd "C:\Users\Vivek1999\Desktop\Codovate-Fresh"
npm.cmd run data:deploy:render -- --api-url=https://YOUR-SERVICE.onrender.com
```

This command checks Render's database readiness, reads the real Supabase public counter through the API, and verifies Codovate's CORS origin. Only after these checks pass does it build the frontend and deploy **Firebase Hosting only**, using a temporary Hosting config with no Functions rewrites. No Firestore, Functions or Secret Manager deployment is attempted. The temporary config is removed and the original `firebase.json` is preserved.

After a successful release, it saves the public API URL to the ignored `frontend/.env.local`, preserving existing Firebase web settings. Future `npm run deploy` or `npm run data:deploy` commands reuse the Render path. Render automatically deploys API changes pushed to main. If the local environment was removed, supply the URL explicitly again.

Firebase Hosting is a separate service from Authentication. Hosting deployment must still be allowed by the project's Firebase account status and Hosting quota. If Google blocks Hosting too, the static frontend requires a separate static host; do not expect this command to bypass account restrictions.

## 5. Verify the real account flow

Sign in with an existing Google/Firebase account, complete its fresh application profile, and verify a connection request, team join and message between two accounts. Confirm new records in Supabase's `codovate` tables. Verify that photos/banners and private PDF upload/download succeed with UploadThing. The live deployment is not complete until the service, Hosting release and these authenticated checks pass.

The coding workspace has no Render account, server secrets or live Firebase Admin credentials. The Blueprint and tooling can be prepared and tested here; entering secrets and starting the service must occur in the owner's Render account. The public service URL can be shared for verification; passwords, private keys and tokens must remain private.

## When Render says the API could not start

Deploy the latest commit. Startup logs now include safe lines beginning `Configuration:` which identify every missing or invalid setting without printing its value. In Render **Environment**, each setting's Value must contain only the value after `=` from the local private file: paste the complete JSON object for the PostgreSQL/Firebase settings, not a local filename, the entire `KEY=value` assignment, Markdown fences, or extra surrounding quotes.

`FIREBASE_SERVICE_ACCOUNT_JSON` requires the downloaded service-account file, including its private key; Firebase browser config and Supabase publishable keys are different settings. `UPLOADTHING_TOKEN` requires the full UploadThing v7 server token, not an older standalone `sk_` API key. The callback uses Render's automatic public URL; an explicit callback must be HTTPS and end in `/api/jobs-uploads`.

If the server starts but `/health` returns 503, logs beginning `PostgreSQL readiness:` distinguish authentication, TLS, network and missing-schema failures. Share only these diagnostic lines for troubleshooting. Keep private values, JSON files, passwords and tokens in the operator PC/Render environment.
