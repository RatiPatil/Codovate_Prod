# UploadThing on My profile

The `/profile` page stores new profile photos and banners in UploadThing and
accepts an HTTPS résumé link. It has no PDF upload option. Firebase
Authentication supplies the user's identity, and the
Render API verifies it. File ownership and profile references are stored in
Supabase PostgreSQL, in the private `codovate` schema.

- Photos and banners: JPEG/PNG/WebP, up to 4 MB. The verified callback creates an
  owned asset, and a server transaction saves the UploadThing URL strings in
  `profiles.data.photoUrl` and `bannerUrl`.
- Résumés on My profile: the link field is always visible. The server validates
  an HTTPS URL and saves `resumeUrl` using the existing version check. Reviewers
  need permission to open the linked file at its provider. Existing private PDF
  references remain viewable through authorized signed downloads.
- Media updates preserve discovery sharing preferences. They do not publish a
  private profile or banner. Application reviewers need access to the exact
  application to download its submitted résumé version.
- Existing HTTPS résumé links still work. Fresh image uploads use UploadThing, with
  no Firebase Storage or Firestore quota requirement.

## Required UploadThing app setting

The separate Jobs applicant-profile PDF uploader still requires an UploadThing
plan that supports **private files**. Its free plan rejects these transfers with: "Private files are not
allowed for free apps. Upgrade your app to a paid tier to enable private files."
An app-owner billing change is required to enable this provider feature;
redeploying the website, changing SQL tables or enabling ACL overrides cannot
enable private files on the free plan. Until private uploads are available,
students can use the résumé link field on My profile. The link field does not
make an UploadThing request or require private-file support.

These routes explicitly request `public-read` access for images and `private`
access for résumés. In the same UploadThing app that issued the Render service's
`UPLOADTHING_TOKEN`, open **Settings** and enable **Allow Overriding ACL**.
UploadThing requires this setting for per-route access controls; otherwise
transfers can be rejected even after the API has returned a signed upload URL.
See the official [file route ACL documentation](https://docs.uploadthing.com/file-routes).

Keep résumés private. Removing the private ACL or substituting permanent public
PDF URLs is not a fix. Also check that the app is active and has upload capacity.
Tokens belong only in the server environment, never in frontend variables.

Follow [Render API setup](RENDER_API.md) for server configuration and
[Supabase setup](SUPABASE_DATA.md) for the database. The deployed callback is
`https://codovate-api.onrender.com/api/jobs-uploads`. UploadThing must be able to
reach this HTTPS endpoint to confirm completed uploads.

## Troubleshooting a transfer

- **Failed to report event "upload" to UploadThing server**: check API reachability
  and CORS. The v7 client sends `b3` and `traceparent`, plus Authorization,
  Content-Type and the UploadThing package/version headers. All six must be
  accepted by the Render API for the site's origin.
- **XHR failed 400**: this is a file-transfer rejection, not a successful upload.
  In browser DevTools → Network, select the failed ingest PUT → Response and read
  the provider's message/code. Check ACL settings, file limits or token settings
  according to that reason. Do not share signed request URLs, headers or tokens.
  The client translates known rejection reasons into safe, specific messages.
- A successful callback must still be followed by a successful profile/resume
  save. Failed transfers cannot create a usable profile résumé reference.

Local tests use synthetic files, callbacks and PostgreSQL transactions. A real
upload/download acceptance check requires the deployed app settings, server
credentials and a signed-in account.
