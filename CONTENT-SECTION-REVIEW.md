# Staff page-section and card draft review

Extends the private manager/owner-only website editor to twenty literal content slots across Home, Lodging, Cabins, Camping & RV sites, UTV Rentals, Guided Tours and About. The baseline is extracted from the exact reviewed pages; the browser fixture compares every heading, first paragraph, initial photo and alt against the actual page DOM. Section drafts are distinct from intro and hero/presentation drafts. Each is versioned and can be reloaded, revised, or previewed as a card within the staff desk without changing published content.

Only bounded plain text and local reviewed media choices are allowed. Photos with uncertain identity (specific cabin or individual campsite) cannot be substituted with another category. Some cards deliberately have only the verified original photo. The UTV and About slots are text-only. The existing booking buttons, SEO fields, guest pages, route visibility and policy/rate controls are untouched; proposed text still requires owner review for factual accuracy before publication.

The candidate SQL lives under docs/sql and is **not** a production migration. It independently verifies active staff role, source-version and exact field constraints, serializes only the targeted private row, checks optimistic UUID revision, and updates the draft and audit marker only. The route remains behind the existing staff/content feature gates and exact same-origin POST checks. No new guest/public route, upload endpoint, arbitrary media URL, or publish action exists.

Before activation: isolated staging with real two-connection concurrency and verified staff login; choose approved exact public design and revalidate/rebase source versions against that release; define additional full-page slots and original media upload/validation/storage/versioning; build an owner-reviewed preview/publish/rollback workflow that cannot change booking terms, rates, policies, links, map/inventory or customer data inadvertently. Keep all production flags disabled until reviewed and approved. A card preview is not an exact full-site preview or public publication.

## Expanded review: January 2

The owner/manager draft editor now covers 39 exact source slots on ten pages
(53 total release slots including the seven intro and seven hero controls).
Additional core text includes home basecamp and founder introduction. The
Food & Essentials page includes four local establishment descriptions; Ride
Your Own and Group Tours include introductory/planning text and five tour
cards each. Copy and appropriate local photo alternatives can be reviewed,
saved, reloaded and included in the versioned combined release preview.
Secondary pages deliberately have section-only drafts: headers, heroes,
links, booking buttons, pricing, coverage/waiver terms and operational
settings remain unchanged. No guest page is modified. New uploads still
have the separate private staging workflow; attaching and publishing actual
uploads, approving the final design, and a real public release transition
remain gated work.
