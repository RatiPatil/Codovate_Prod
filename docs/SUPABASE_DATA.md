# Fresh Supabase data with Firebase sign-in

The owner's final choice is a **fresh application database**. Firebase authentication accounts stay in their existing project. This setup does not export Firestore, migrate authentication users, rename Firebase UIDs, or delete source records.

## What changes

- Firebase Auth still signs in and persists the session. Google sign-in uses the same Firebase project and UID. No Supabase Auth account or second password is created.
- The app creates an application profile on first authenticated visit. Its identifier is the existing Firebase UID. A profile record is not an authentication account.
- 46 PostgreSQL tables cover existing document collections, including private profiles, onboarding, discovery, connections, teams, project teams, tasks, messages, mentoring, jobs, applications, placement, notifications, and the account directory.
- Each table preserves its original JSON document contract in a JSONB `data` column, plus full `path`, `collection_path`, `id`, monotonic `version` and `modified_at`. This is a document-shaped PostgreSQL schema, not a normalized relational redesign. Cross-record relationships and transitions are checked by the application API inside PostgreSQL transactions.
- UploadThing still holds image/PDF bytes; PostgreSQL holds file ownership, URLs, private résumé versions and application associations. No runtime Firebase Storage reads or writes remain.
- `frontend/src/dataStore.js` preserves the existing screen API but sends requests to the authenticated PostgreSQL server. It does not use the Firestore SDK. There is no silent Firestore fallback.
- Chat and presence refresh every 2–3 seconds, other subscriptions within 8 seconds. Identical subscriptions share a request, saves refresh local subscriptions immediately, hidden tabs pause polling, and failed subscriptions stop until explicitly retried. These are polling subscriptions, not Supabase Realtime channels.

Existing Firestore content and user-entered records will **not appear** in the fresh database. They remain untouched at the source. Imported Firebase users can still sign in; their new application profiles start empty. Static reference directories bundled with the site remain available. Re-enter or separately seed application content as needed. A legacy Firebase file path by itself requires a new UploadThing upload; HTTPS résumé links remain supported.

## Authorization and secrets

Browser requests carry Firebase ID tokens. The Node API verifies token signature, project, revocation and disabled status through Firebase Admin and derives roles from trusted Firebase custom claims. Client-supplied user/admin fields are ignored. The PostgreSQL gateway enforces the original document shapes, ownership, member access, status transitions, immutable identity fields and server timestamps. Job/file writes keep their existing validated server commands.

Tables live in the private `codovate` schema with RLS enabled and no privileges for `anon`, `authenticated` or `PUBLIC`. Do not expose this schema through Supabase Data API, grant browser roles access, or put database credentials/service-role/UploadThing secrets in Vite variables. The supplied publishable key is not an administrative database credential and is not needed by this server-mediated design. No third-party Supabase Auth integration is needed.

The server uses a trusted database connection. Use a dedicated database role with the minimum required `codovate` privileges for production if creating a separate role. If that role is subject to RLS, grant its server-only policies explicitly; browser-role policies must stay denied. The supplied operator `postgres` login works for initial setup and is kept server-side. TLS verification is always enabled; use the downloaded Supabase CA.

All writes use a transaction-scoped advisory lock; read-only requests use concurrent, repeatable-read transactions. This deliberately favors consistency at Codovate's current scale: invitation acceptance, capacity, reverse connections, counters, directory/history projections and file bindings commit atomically. Client transactions send read versions and retry conflicts with fresh reads. Narrow queries use parameterized JSONB filters; more than 10,000 matching rows requires narrowing the search. This design should be revisited for large-scale throughput.

## Apply from the authorized Windows PC

The cloud coding workspace does not hold the operator's database password/CA or Firebase Admin credentials. The SQL and API code are prepared and locally tested; that is not proof of a live schema change or deployment.

Open PowerShell in the repository. Install both frontend/backend dependencies and the scripts dependencies:

```powershell
cd "C:\Users\Vivek1999\Desktop\Codovate-Fresh"
git pull
npm.cmd ci --prefix frontend
npm.cmd ci --prefix jobs-server
npm.cmd ci --prefix scripts
$env:PGHOST = "aws-1-ap-south-1.pooler.supabase.com"
$env:PGPORT = "5432"
$env:PGDATABASE = "postgres"
$env:PGUSER = "postgres.ejquyezrtsxjgqddluda"
$env:PGSSLROOTCERT = "$env:USERPROFILE\Downloads\prod-ca-2021.crt"
$env:PGPASSWORD = ([System.Net.NetworkCredential]::new("", (Read-Host "Supabase database password" -AsSecureString))).Password
npm.cmd run data:setup
npm.cmd run data:check
```

`data:setup` applies `supabase/migrations/202612110001_fresh_application_data.sql` and writes a checksummed migration ledger in one transaction. It is safe to rerun unchanged migrations. It never contacts Firebase. `data:plan` prints the plan without connecting. The former `check-migration-access.mjs` still checks **both old source and destination**; its Firestore quota result does not block this fresh setup.

### Host the API using existing Firebase Functions

Functions are used as the API host; their database is PostgreSQL. This deployment requires Firebase/Google Cloud billing and Secret Manager to be available, even though Firestore is unused. If billing is unavailable, use the external Node host below. Do not attempt to fix billing by transferring Firebase users.

With the same PowerShell environment:

```powershell
npm.cmd run data:configure -- --apply
# Set UPLOADTHING_TOKEN through Firebase Secret Manager if not already configured:
npx.cmd firebase-tools@15.34.2 functions:secrets:set UPLOADTHING_TOKEN --project codovate-dev
npm.cmd run data:deploy
Remove-Item Env:PGPASSWORD
```

`data:configure` verifies destination connectivity and the schema, writes a temporary private config file, sends it to the `CODOVATE_POSTGRES_CONFIG` server secret, then removes the temporary file. `data:deploy` deploys the PostgreSQL-backed API before releasing Hosting. It does not deploy Firestore rules/indexes. Leave `VITE_API_BASE_URL` blank for this host. Existing upload callback URL remains `https://codovate.in/api/jobs-uploads`.

### Host the API outside Firebase

For Render, use the prepared [Blueprint, local secret preparation and Hosting-only deployment guide](RENDER_API.md). The Supabase schema does not need to be applied again.

`jobs-server/src/http-server.mjs` is an alternative Node 22 server for a Node-capable host. This permits database operations without deploying Firebase Functions. Run `npm ci --omit=dev` and `npm start` in `jobs-server`. Configure these **server-side** environment secrets:

- `CODOVATE_POSTGRES_CONFIG`: JSON with `host`, `port`, `user`, `password`, `database`, and optional `ca` certificate contents (not a local Windows path).
- `FIREBASE_SERVICE_ACCOUNT_JSON`: trusted Firebase Admin service-account JSON, or use the host's trusted Google application-default credentials. This authorizes token revocation/disabled-account checks; it does not migrate any Firebase user.
- `UPLOADTHING_TOKEN`: existing UploadThing server token.
- `JOBS_UPLOAD_CALLBACK_URL`: `https://YOUR-API-HOST/api/jobs-uploads`.
- `ALLOWED_ORIGINS`: comma-separated website origins, default `https://codovate.in,https://www.codovate.in`.
- `FIREBASE_PROJECT_ID`: existing project, default `codovate-dev`.

Set **public** `VITE_API_BASE_URL=https://YOUR-API-HOST` in the frontend build environment, rebuild and deploy Hosting. The app sends Firebase Bearer tokens to this API; no database credential goes to the browser. `/health` reports the service name, API version and readiness; it checks PostgreSQL table availability without returning private connection or account details. A chosen host, credentials and live connectivity must be configured before this alternative can work.

## Verification and deployment gate

Local tests run real PostgreSQL SQL through PGlite with the same migration, gateway and store; transaction serialization is supplied by the test pool because PGlite does not provide advisory locks. Tests cover browser-role denial, private profiles, mass assignment, connection decisions, blocked chats, invitations, project capacity, atomic rollback, optimistic conflicts, job commands, query cursors, and TLS configuration. Existing Firebase rules tests are historical coverage, not PostgreSQL authorization verification.

Before calling the live change complete, run the target setup/check, deploy the API and Hosting, sign in with an existing Firebase Google account, and verify a team request/connection/chat round trip in two separate accounts. Confirm new records in the appropriate `codovate` tables in Supabase and no browser `firestore.googleapis.com` data requests. The production database and website have not been verified by local tests.
