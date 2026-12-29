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

### Blog and event review
The original blog index and three article URLs are restored with the original
April 29, 2026 publication date, practical topic structure, original property
photography and links to each other. Generalized helmet-law and age claims,
unverified safety credentials, and overconfident technical advice were not
carried forward; current requirements must be confirmed with the outfitter.
The events page retains the original published April 10, 2027 trail cleanup
(9 AM, details to come, RSVPs preferred), annual July 4th weekend celebration
(no invented exact date/time), past event types and pavilion/contact details.
No registration form, customer messages or additional events were created.
The legal routes remain held for owner review.

### December 28 review alternatives

All 38 sitemap paths now have static guest entries linked through the guest
navigation. The three original legal pages link to their existing hosted
Termageddon policies, which were confirmed directly. The cookie page links to
the original cookie information for this preview only; it must not become a
self-link after the domain is moved. The original legal text is not rewritten
or silently applied to a replacement checkout. Policy and consent review and
owner acceptance remain mandatory before cutover. The contact and gallery
pages link to the verified Mill Creek Facebook and Instagram profiles listed
by Arkansas Tourism. These links do not load tracking feeds automatically.
The original contact form and live social feed still need a secure delivery
and consent configuration if desired in the replacement site.
