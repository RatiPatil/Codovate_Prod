# Database migration audit

Status: the owner subsequently selected a **fresh Supabase PostgreSQL application database**, retaining Firebase authentication accounts and UIDs. Existing Firestore records do not need to be exported. Source quota no longer blocks fresh setup.

The new schema and application data adapter are implemented; see [fresh setup and deployment](SUPABASE_DATA.md). Live schema application and API/Hosting deployment still require the authorized operator environment. The inventory below describes the former Firestore dependencies; production app reads/writes now use the PostgreSQL data gateway.

## Original dependency inventory

- 39 production frontend files directly import Firestore or Firebase Storage.
- 48 executable document contracts exist, including nested document types.
- Firebase Functions jobs/profile commands use Firestore transactions and UploadThing ownership records.
- Rules protect private profiles, mobile visibility, applications, chat membership, mentoring, and file metadata. Equivalent authorization must exist before cutover.
- Google authentication can retain Firebase UIDs. Target primary/foreign keys must support Firebase text UIDs, including existing imported IDs. Renaming IDs would break relationships.
- Removing email/password sign-in requires a tested Google account linking path for existing accounts; do not delete imported identities.
- UploadThing holds new file bytes. SQL holds metadata/permissions and immutable résumé associations. Previously uploaded Firebase files need a separate, access-controlled transfer or readable compatibility period.

## Modules requiring migration

Profiles and onboarding; student discovery/preferences/shortlists/dismissals; mobile privacy;
connections and invitations; team/project membership and recruitment; conversations/messages,
read receipts and typing; mentoring sessions/bookings/workspaces/messages; opportunities,
applications and saved opportunities; jobs/company/applicant profiles and private upload metadata;
placement content/progress and learning resources; project library; notifications; study fields;
admin directory, roles and aggregate counters.

## Historical full-data migration checklist (not required for fresh setup)

1. Create an authorized destination and store its secrets outside the repository/browser.
2. Provision schemas, indexes, foreign keys and row/operation access policies.
3. Export all source documents recursively, preserving full paths and timestamp/reference types.
4. Import idempotently into an isolated target; quarantine malformed rows instead of silently dropping them.
5. Reconcile row counts, identifiers, relationship integrity and file ownership.
6. Replace every frontend/backend Firestore operation, including realtime subscriptions and transactions.
7. Verify Google tokens and enforce authorization at the target without exposing service-role keys.
8. Test account ownership, admin access, private files, team/chat membership, duplicate applications and concurrency.
9. Reconcile changes made during migration; perform a controlled cutover and retain a rollback export.
10. Confirm no remaining runtime Firestore/Storage dependency before describing the migration as complete.

## Frontend access inventory

- `frontend/src/AdminLiveSummary.jsx`
- `frontend/src/AdminOperations.jsx`
- `frontend/src/AdminUserDirectory.jsx`
- `frontend/src/App.jsx`
- `frontend/src/AptitudeLearningSummary.jsx`
- `frontend/src/AptitudeReader.jsx`
- `frontend/src/Community.jsx`
- `frontend/src/CommunityCount.jsx`
- `frontend/src/MentorChat.jsx`
- `frontend/src/MentorWorkspace.jsx`
- `frontend/src/MobilePrivacy.jsx`
- `frontend/src/ModernTeams.jsx`
- `frontend/src/PeerDiscovery.jsx`
- `frontend/src/Placement.jsx`
- `frontend/src/ProjectLibrary.jsx`
- `frontend/src/StudyFieldAdmin.jsx`
- `frontend/src/TeamChat.jsx`
- `frontend/src/TeamHub.jsx`
- `frontend/src/TeamTaskBoard.jsx`
- `frontend/src/TeamWidgets.jsx`
- `frontend/src/careerData.js`
- `frontend/src/chatSignals.js`
- `frontend/src/communityData.js`
- `frontend/src/data.js`
- `frontend/src/discoveryData.js`
- `frontend/src/firebase.js`
- `frontend/src/growthData.js`
- `frontend/src/jobs/jobsApi.js`
- `frontend/src/mentorChatData.js`
- `frontend/src/mentoringWorkspaceData.js`
- `frontend/src/notificationData.js`
- `frontend/src/onboardingData.js`
- `frontend/src/opportunityCounts.js`
- `frontend/src/profileData.js`
- `frontend/src/projectTeamsData.js`
- `frontend/src/resumeData.js`
- `frontend/src/session.jsx`
- `frontend/src/teamHubData.js`
- `frontend/src/teamTasksData.js`

## Connection readiness findings

- Destination: Supabase PostgreSQL (confirmed by owner).
- The provided direct database endpoint resolves to IPv6; this workspace returned
  `Network is unreachable` when opening its database TCP connection. Use the exact
  **Session pooler** host, port and username from the project Connect dialog instead
  of guessing its region or hostname.
- No usable Firebase Admin application-default credentials were detected in this
  cloud workspace. ADC established on the Windows operator PC does not transfer
  here. A live source export must run from an authorized environment.
- A Supabase publishable key is a public client key. It is not database administrator
  access and must not be used to bypass row-level security for imports.
- A database password was supplied in chat. Rotate it and keep its replacement in
  a private local environment variable or secret manager, never in source control.
- The supplied connection text is not standard PostgreSQL URL syntax. Use the
  Connect dialog's URI format with a colon between username and password, and
  URL-encode password characters when necessary. Do not publish a complete URI.

No application runtime has been switched, and no live migration is claimed.

## Session pooler follow-up

The owner supplied the Supabase Session pooler host, port 5432 and project-qualified
username. A TCP attempt from this cloud workspace was refused; this does not prove
the database is unavailable from the Windows operator PC. The source credentials
are also on that PC. Use the read-only preflight there before any export/import.

Set `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` and `PGPASSWORD` locally, then run:

```powershell
git pull origin main
npm.cmd --prefix scripts ci
node scripts/check-migration-access.mjs --project=codovate-dev
```

Enter the password using a masked prompt instead of typing it into command history:

```powershell
$databaseSecret = Read-Host "Rotated Supabase database password" -AsSecureString
$env:PGPASSWORD = ([System.Net.NetworkCredential]::new("", $databaseSecret)).Password
Remove-Variable databaseSecret
```

If the database uses a CA not trusted by Node, download its certificate from the
Supabase dashboard and set `PGSSLROOTCERT` to that local PEM path. Never disable
TLS certificate verification to get past a connection error. The publishable key
is not an administrator password. The check returns only readiness booleans and
bounded diagnostics, never data records or secrets. It opens a read-only SQL
transaction and performs no source or destination writes. A passing preflight
does not indicate that migration or application cutover has been performed.
