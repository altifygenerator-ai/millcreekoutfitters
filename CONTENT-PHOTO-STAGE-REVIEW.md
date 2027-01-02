# Private new-photo staging (preview only)

The staff content panel now has an owner-only photo candidate flow. It checks the separate preview gate before showing the form. It accepts a real JPEG, PNG or WebP under 3 MB, requires an actual existing image-bearing slot and an accurate plain-text alt description plus confirmation of the right to use the photo. The server checks byte signature, canonical base64, dimensions and image count, decodes through pinned Sharp, rotates from EXIF, resizes to at most 1600×1600, converts to opaque WebP, strips original metadata and caps output at 1 MB. It refuses malformed, animated, oversized and unsupported uploads. Files never use an untrusted file name or user-provided URL.

The pinned Supabase Storage SDK adapter checks the actual restricted, non-public staging bucket before any create. It does not provision a bucket. The object name binds the normalized bytes, alt text, explicit slot, design ID and exact source tree. Upload is create-only (`upsert:false`) and no public URL is returned. A private readback with exact hash, MIME and length is required even for a duplicate or uncertain upload. The resulting receipt is only evidence of staged bytes, not approval, draft assignment or publication. No live database, guest page, releases or bookings are affected.

Keep `MCO_ENABLE_CONTENT_PHOTO_STAGE_REVIEW` unset until a separate approved isolated preview project exists. The server also requires `VERCEL_ENV=preview`, existing staff/draft/release review flags, exact `MCO_CONTENT_RELEASE_REVIEW_ID` and `MCO_CONTENT_RELEASE_SOURCE_TREE`, `MCO_CONTENT_STAGE_BUCKET=mco-content-review-private`, and `MCO_CONTENT_STAGE_PROJECT_URL` matching the configured isolated Supabase instance. The bucket must be private, restricted to only image/webp and at most 1 MB. It must deny all browser-role direct access; verify bucket/object RLS, signed-out/manager cross-role reads and hosting rate limits before actual deployment testing. Never use the production database or public media bucket. Confirm private storage allowance/retention, approved design/source and actual photo ownership and subject mapping with the owner. An owner review is not a public release; persist candidate metadata with revision and immutable approved release, implement safe public rendering and rollback, and only then connect selected uploaded photos to editable drafts. Existing local photo choices remain unchanged. No real storage credentials, uploads, provider calls or production activation were performed in this review.

The actual Sharp decoder and actual Storage SDK are exercised with synthetic image bytes and a local mock transport. Test cases cover orientation, resizing, metadata stripping, invalid input, preview gates, immutable replay, bucket restrictions and corrupted readback. Actual private storage and live authentication remain separate tests.

### Revision-bound private photo attachment review

In an isolated approved preview, save the relevant section or presentation
draft, stage a new candidate, then load the saved-draft photo review. The
owner can attach that exact staged candidate and see the normalized image
in the private admin as a canvas preview. The authenticated no-cache
endpoint validates the content hash, geometry, slot, design, source tree,
alt and immutable private object again; no public URL is exposed. Attach
and detach use the exact attachment revision, and attachment also checks
the currently saved draft revision. Reload rechecks that evidence. Draft
changes or a release-pointer change stale the attachment, and its image is
withheld until reattached to the current revision. Logout clears the preview.

The candidate-only SQL in content-release-review.sql independently checks
owner, active approved design/source and manifest, serializes against the
existing source-draft and release locks, and stores only private attachment
metadata. It does not change any actual draft's local photo selection or
published content. Release publication in the isolated review refuses
while an attachment exists, avoiding silent omission of a chosen private
image. Detaching never deletes the staged object or touches guest content.
Rollback of an existing review release is independent of the sidecar.
No public asset promotion, actual publish path or production provider/DB
mutation is authorized. Connecting the private image to a public released
page remains a distinct promotion/immutable release and verified rollback
task.
