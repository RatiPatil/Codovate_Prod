# Full Students workbook import

Target: `codovate-dev`. The workbook is private and must remain outside the Git repository. No workbook, names, contacts, emails or private records belong in commits. Only aggregate counts and row-number/reason reports are suitable for sharing.

Supported column layouts: the original `Name / mobile no / email address / Tal / PROGRAM`, or `Name / Email / Contact / Department`. Tal is optional. Ambiguous duplicate aliases fail validation. Missing locations, graduation years, verified mobile status, achievements and experience are not invented.

The supplied workbook contains 4,448 data rows. Validation with the actual Excel reader found 1,391 eligible rows, 916 invalid-contact rows, 1,956 conflicting-contact rows and 185 exact duplicate rows. Invalid phones include 796 blanks and 116 ten-digit values that do not meet Indian mobile-number validation. Existing database overlap is unknown until an authenticated import; eligible does not mean newly created. Rows with shared/conflicting identities are held for review rather than arbitrarily assigned to an account.

New invited profiles keep uppercase names, normalized private contact information and the supplied department. Suggested skills remain separate from confirmed skills. One department suggestion is omitted per student using a stable per-email selection, matching the earlier variety request without inventing confirmed expertise. Goals and domains use deterministic per-email selections from department-appropriate pools, with `importAssignedDefaults` marking the values as import defaults. Two goals are selected; a repeat import does not reshuffle them. These are suggestions, not self-reported student interests. Students can edit them later. Existing profiles and student preferences are never overwritten by this import. New accounts have unverified emails and private random passwords; no shared password is generated or sent. The import does not send messages or invitations.

New supported department mappings include Master of Computer Applications, First Year Engineering and Electronics and Computer Engineering. First Year Engineering remains a broad source label; no specific engineering branch is inferred. The study filter recognizes the additional supplied labels.

Discovery publication follows the existing workflow and respects explicit privacy opt-outs and student-managed cards. Mobile/email fields are not copied into public cards. An existing account with a different UID is preserved and is not mistakenly published using a nonexistent generated UID. Progress prints every 25 eligible rows. Safe reruns preserve existing profiles and recover an account whose profile creation was interrupted.

## Run on the authenticated operator computer

Save `Full Students.xlsx` in Downloads, then from the Codovate repository folder use PowerShell:

```powershell
git pull origin main
npm --prefix scripts ci
node scripts/import-students.mjs --file="$env:USERPROFILE\Downloads\Full Students.xlsx" --dry-run
npm run deploy
node scripts/import-students.mjs --file="$env:USERPROFILE\Downloads\Full Students.xlsx" --apply --project=codovate-dev --ack-private-rules
```

Apply verifies that the deployed privacy rules match the checkout before creating users. `--ack-private-rules` acknowledges this existing importer check; it does not weaken rules. Run with the existing trusted Application Default Credentials for this project. If credentials are missing, configure them through the normal local Google/Firebase administrator login; never paste private keys into chat. This Cloud workspace's application attempt stopped at credential verification, before creating accounts.

Fix held rows in the source workbook using confirmed contact details and rerun; do not manufacture missing emails/phones or erase identity conflicts. The uploaded row-number validation report identifies rows needing review without reproducing personal values.
