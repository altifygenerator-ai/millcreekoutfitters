# Mill Creek Outfitters — design and development standards

Status: standing quality requirements; visual art direction **not yet approved**. The current interface is a reversible design preview for review. Do not commit to a permanent visual identity before agreeing on the project direction. Apply these standards to all future public and operational UI work, including incremental changes. The full owner-supplied Hometown Web Services master design directive is retained in the project conversation and remains authoritative; this project-specific summary does not replace it.

## Discovery and art direction
Review existing brand assets, property photography, campground map, site content and booking workflows, as well as relevant real-world outfitter, campground and reservation websites. Establish audience, user tasks, brand personality, 3–5 visual characteristics, typography, color hierarchy, imagery, layout, navigation, density, borders, motion, conversion goals and signature details. Record the approved direction and design tokens here before visual implementation. Do not reuse another business's template or copy competitors. Make reversible decisions where information is missing; never invent facts.

## Public website
Design for people planning an Ozarks stay or ride, with clear access to campsites, cabins, UTV rentals, guided tours, packages and accurate date-based availability. Preserve approved original branding and use authentic business photography and map assets. The map must remain usable on touch and keyboard, with textual availability states as well as color, and clear individual-unit details. Distinguish a specific-site guarantee from a preference. Preserve selections across booking steps. Show verified rates, deposits, fees, taxes, restrictions and cancellation terms; do not imply availability or coverage that has not been confirmed. Protect against stale inventory, duplicate bookings and duplicate charges on the server. Preserve useful existing URLs and search visibility at cutover.

## Staff and owner application
Operational UI is not a marketing site. Prioritize a practical calendar, arrivals/departures, reservations, availability blocks, insurance/waiver exceptions, balances, inventory, point of sale, reports, staff permissions and content management. Use compact tables, lists, calendars, filters and search where appropriate; show actionable exceptions rather than decorative metrics or greetings. Keep common actions close to the record, preserve navigation/filter state, confirm destructive actions, and make errors recoverable. Apply server-side role checks and never expose customer data publicly. Design mobile staff workflows separately from desktop reporting.

## Craft and copy
Use intentional typography (normally one or two families), spacing, grid, visual rhythm and accessible contrast. Favor real content over decoration. No generic hero formulas, gratuitous cards, badges, icon grids, gradients, glass effects, excessive rounded containers, invented statistics or default component-library appearance. Use concise, specific, natural writing that fits the business, not generic slogans, filler or repeated marketing formulas. Never fabricate reviews, photos of the business, prices, amenities, scarcity, policies or business credentials. Purposeful creative exceptions are allowed when supported by the approved art direction. Avoid unrelated styling changes during feature work.

## Accessibility, performance and technical quality
Target WCAG 2.2 AA: semantic structure, labels, keyboard support, visible focus, screen-reader states, adequate contrast, accessible dialogs, reduced motion and comfortable touch targets. Evaluate mobile independently; test representative widths 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px and intermediate widths. Use appropriately sized images, stable layouts, efficient fonts, minimal unnecessary JavaScript and maintainable shared tokens. Target LCP <= 2.5 s, INP <= 200 ms and CLS <= 0.1; report actual measurements separately. Keep private routes out of indexing and require authentication. Never commit credentials or private exports. Preserve working business logic and integrations.

## Release gates
1. Design/composition pass: inspect actual rendered desktop, tablet and mobile pages and refine typography, alignment, spacing, images, hierarchy, navigation and controls.
2. Humanization pass: independently review for generic AI patterns, repetitive layouts and copy, fabricated content, unnecessary elements and poor brand fit; fix findings.
3. Functional/production pass: exercise navigation, forms, accessibility, date and pricing rules, calendar, checkout, role restrictions, loading/empty/error states, responsive behavior, assets, SEO and integrations using authorized isolated test data. Check console/build errors and regression risks. Reinspect after corrections.

Report implemented, visually verified, functionally tested, deployed, production verified and awaiting configuration as separate stages. Never claim browser review or successful real integration tests without evidence. No live reservations, charges, messages or domain cutover before authorization and reconciliation.

## December 13 design preview

The guest plans a weekend around a trail ride. Put the choice between guided rides, rentals and a place to stay within reach on a phone. Keep the Combs location visible. Use the original badge and genuine trail photography. Local files in public/media are optimized copies from the Mill Creek homepage. Verify publication rights and final seasonal details before launch.

| Reference | Decision for Mill Creek |
| --- | --- |
| millcreekoutfitters.com | Preserve the badge, real locations, phone access and the separate Peek paths for stays and rides. |
| leadvilleatvtours.com | Keep the phone and reservation action easy to find. |
| wolfpenatv.com | Give the campground and trail maps distinct links alongside lodging. |
| atvresort.com | Make cabin types explicit. Reviewed indexed lodging pages only. |
| coloradoadventurerentals.com | Put directions and practical rental questions near the trip choices. |
| rmar.netlify.app | Keep the machine choice separate from route selection. |
| silverplumerentals.com | Explain the rental option plainly. Reviewed indexed pages only. |
| mystichillshideaway.com | Plan the overnight stay and ride on one site. |

Use forest ink #132923, warm paper #F8F5EC and badge gold #FFBD4E. Reserve gold for primary actions and use text for all operational states. Barlow Condensed 800 sets headings. Source Sans 3 carries body copy and controls. Keep the 1240px reading area, compact desktop navigation, mobile menu and clear focus indicators. Prioritize location photography and readable route duration over decorative graphics. Keep prices off the preview until reconciled.

The front desk opens to a time-ordered snapshot of confirmed reservations in Arkansas time. Make unit search and day filters accessible one-handed. Show totals second. Future booking detail, register and reports should preserve the selected date, filter and unit. Keep cash tender, charge to booking and physical returns distinct. Verify coverage again at handoff. A schedule row cannot authorize release.

This visual proposal remains open for review. Keep the public availability gate, staff authentication, noindex and current booking paths until cutover.
