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

## January 2 complete authored-page header coverage

The private introduction editor now offers **all 24 authored static guest
pages** in the reviewed checkout (including home); 17 additional exact
headlines and opening paragraphs are bound to the existing HTML and a
SHA-256 source version. Archived article publication dates remain separate
unchanged markup. The FAQ, events and blog index have no page-level hero in
the source and do not gain fake hero controls. The other 21 authored pages
have exact source-bound main-photo choices, including 14 newly supported
pages, with only known local property/trail photos offered as alternatives.
This is draft review, not a change to public guest content or URLs. The
39 previously supported body/card slots remain separate, giving 84 combined
review slots across 24 pages. The private combined release preview supports
intro-only pages and will reject any old, incomplete or mismatched manifest.
The body/section picker lists only pages with actual scoped sections.

Remaining CMS requirements: arbitrary body/list/FAQ/gallery content editing,
structured event/article authoring, video editing, private hero photo promotion
and approved production apply/rollback, subject to owner decisions and real
storage configuration. Do not treat draft controls as a public publishing
workflow. Four held legal routes, redirects, booking behavior and SEO remain
unmodified.

## FAQ and gallery review

Fourteen exact non-policy FAQ question/answer slots and all twelve existing gallery figures now have separate private drafts. Editor fields follow their purpose: question and answer for FAQ, selected reviewed gallery photo, editable accessible image description and caption for the gallery. Gallery choices are restricted to the twelve actual original figures; photo changes initialize both description and caption from the selected source, and staff may review those texts. Pet and cancellation policies remain held for policy approval. The draft release displays actual gallery figures in source order, not generic cards, and explicitly identifies the held FAQ policies. Combined manifest: 110 exact review slots on 24 authored pages, including 65 body/section/FAQ/gallery slots. No guest changes, actual uploads or publishing are performed.
