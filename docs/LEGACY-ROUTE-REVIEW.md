# Legacy URL preservation (before cutover)

On December 27, 2026 the actual original sitemap listed 38 public URLs; an
independent read-only check of the current Vercel alias found the homepage
returned 200, while all 37 other original URLs returned 404.

The inventory is preserved in `legacy-route-inventory.json`; run
`node scripts/check-legacy-routes.mjs` to check the current checkout, or
`node scripts/check-legacy-routes.mjs --require-complete` as a strict
pre-cutover gate. A static entry alone does not establish route behavior,
content equivalence, current provider pricing, complete navigation, or SEO.

- Retain original page paths for lodging, tours, rentals, regional guides,
  detail pages and FAQs. Avoid redirecting a detailed page to a generic home
  page or appending staff-facing implementation notes.
- Check both exact sitemap paths and trailing-slash variants on a deployed
  preview, then verify the destination and the correct canonical URL when
  the actual domain is approved. Keep noindex and current DNS unchanged
  during review.
- Preserve blog and event archives only after reviewing original text,
  dates and event status. Do not imply a historical event is upcoming.
- The original site's terms, disclaimer, privacy and cookie pages require
  explicit review for the new booking/insurance/payment/data flow. Preserve
  existing legal URLs at cutover with owner-reviewed wording, never silent
  substitutions, generic redirects or assumptions that a historic policy
  governs the replacement service.
- The current Peek booking links remain the existing guest booking paths.
  No live reservation, payment, provider or domain change is implied by URL
  restoration.

### Area guide review
The restored `/things-to-do` and `/ozark-st-francis-national-forest-ohv-trail-system`
pages retain the original destinations, approximate travel times, trail
highlights and source destination links in natural guest-facing language.
The new valley photograph is the exact original things-to-do page image
`IMG_2642-1920w.jpg`, optimized locally; the Oark, Blue Loop and overlook
photos reuse already-local original website assets. No additional image
identities or availability, prices, hours or booking claims were invented.
Both pages passed local browser checks at 320, 390, 768, 1024 and 1440px,
including visible navigation, one h1, loaded hero/logo and no horizontal
overflow or uncaught page errors. This is local preview evidence, not
a deployed route check.
