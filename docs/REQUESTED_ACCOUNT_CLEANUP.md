# Requested unnamed account cleanup

The administrator requested removal of two unnamed accounts. Supply the exact UIDs
from the admin directory in the local operator terminal; do not commit real account
identifiers. The script accepts exactly two distinct UIDs and only `codovate-dev`.
No browser delete permission is introduced.

```powershell
node scripts/remove-requested-unnamed-accounts.mjs --project=codovate-dev --uids=UID1,UID2 --dry-run
node scripts/remove-requested-unnamed-accounts.mjs --project=codovate-dev --uids=UID1,UID2 --apply
```

Apply permanently deletes the two Firebase Authentication accounts, after disabling
sign-in and revoking refresh tokens. It recursively removes their `users`,
`adminUsers`, `memberProfiles`, `discoveryPreferences`, `mobileSharing`,
`teammateShortlists` and `discoveryDismissals` documents and child collections.
It preserves shared conversations, application history and other students' data.
It checks both accounts for names and administrator access before making changes,
and rechecks each account immediately before deletion. Concurrent profile edits
cannot be locked across Auth and Firestore; run without editing these accounts.
Reruns can finish document cleanup if a previous run stopped after Auth deletion.
Errors other than `auth/user-not-found` stop the operation. No contact details,
credentials or access tokens are printed.

After `cleanupComplete: true`, the live admin directory reflects the removed rows.
If there were no other changes, 2,876 synced accounts becomes 2,874. The general
directory sync remains available if other external changes also need reconciliation.

Imported UID prefixes are removed only from the admin table's displayed identifier.
The stored UID, full-UID search and access tools keep using the original UID to
preserve profile, connection and chat references and import deduplication.
