# Mill Creek Outfitters — R0.2
Development scaffold for a replacement booking platform. Public-safe source only; this repository is currently public. Never commit credentials, private business reports, customer records, original exports or unpublished configurations.

## Run
Node 22+: npm test. Serve public/ using a local HTTP server for the public preview. Vercel supports the /api functions; set environment variables in the hosting dashboard, not in Git. The optional staff read-only API is OFF by default. It requires Supabase Auth and an active owner/manager row in mc_staff. No booking, payment, email or insurance mutation is implemented in this release.

## Current scope
- Responsive property and tour catalog, actual numbered accommodation identifiers, interactive schematic and date selection. Availability is explicitly unknown until an authoritative inventory/availability feed is enabled.
- Staff sign-in and restricted, read-only inventory/reservation summary integration, disabled until configured.
- Tests for date inputs and public catalog consistency.
- Existing Supabase schema remains the source of truth; no new migrations applied here.

## Next release
Recover the SQL migrations into version control (review private data first), normalize pooled vs named resources, reconcile imported allocations, model shared tours/vehicles/guides and options, version duration-based pricing, build staff calendar and booking API. Then implement Stripe, vQuip, messaging, POS, CMS, reporting and channel sync. Do not accept live reservations until cutover reconciliation and integration tests pass. Do not redirect the existing domain.
