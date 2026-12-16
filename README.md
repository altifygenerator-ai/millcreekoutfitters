# Mill Creek Outfitters — R0.3
Development scaffold for a replacement booking platform. Public-safe source only; this repository is currently public. Never commit credentials, private business reports, customer records, original exports or unpublished configurations.

## Run
Node 22+: npm ci --ignore-scripts followed by npm test. Serve public/ using a local HTTP server for the public preview. Vercel supports the /api functions; set environment variables in the hosting dashboard, not in Git. The optional staff read-only API is OFF by default. It requires Supabase Auth and an active owner/manager row in mc_staff. No booking, payment, email or insurance mutation is implemented in this release.

## Current scope
- Responsive property and tour catalog, actual numbered accommodation identifiers, interactive original campground artwork and date selection. Live map status requires explicit enablement, verified inventory and reconciled allocations. Missing or duplicate identifiers fail closed.
- Staff sign-in and restricted, read-only inventory/reservation summary integration, disabled until configured.
- Tests for date inputs and public catalog consistency.
- Existing Supabase schema remains the source of truth; the four deployed SQL migrations are preserved in supabase/migrations. Apply migrations in version order to an empty development database.

## Next release
Normalize pooled vs named resources, reconcile imported allocations, model shared tours/vehicles/guides and options, version duration-based pricing, build staff calendar and booking API. Then implement Stripe, vQuip, messaging, POS, CMS, reporting and channel sync. Do not accept live reservations until cutover reconciliation and integration tests pass. Do not redirect the existing domain.

## Availability safety gate
Do not enable MCO_ENABLE_PUBLIC_AVAILABILITY or MCO_INVENTORY_RECONCILED until named-unit mappings and all reservation intervals have been reconciled. Assign map_data.unit_key to each confirmed resource (rv-1…rv-14, cabin-a…cabin-f). Explicitly configure all check-in/check-out hours, using America/Chicago local time. A missing mapping or provider error is unknown, never available. This is an informational read only; it does not create a reservation. Staff credentials are not configured in Git.

## Operational safeguards
- Only server-side workflows may invoke business RPCs. Resolve staff IDs from authenticated identities, never request bodies. Browser roles have no direct access. The synthetic PGlite test suite has no connection to hosted data.
- For multi-item bookings call mc_arrive per allocation. Vehicle pickup requires a verified vQuip reference, driver and waiver timestamps and signed applicable guest waivers. Do not populate these from unverified client claims. Record vehicle return before completion. This release has no live vQuip event handler. Arrival is constrained to the allocated interval. Completion requires settled funds, all services started, all vehicles returned and other services ended.
- mc_cash_sale is immediate payment. mc_post_sale posts a charge to a confirmed booking and does not generate a payment. Settle it through the booking balance. mc_reverse_post removes a charge with a manager reason and rejects resulting overpayments. mc_return_item separately records physical returns and adds only resalable units back to stock. A monetary refund alone never restores stock. Keep one request key across retries. Prices are database values. Tax is supplied by trusted server code only. No register UI or reader integration is enabled.
- Staff preview requires TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY and MCO_STAFF_HOST (exact HTTPS hostname without scheme or port) in addition to the staff read flag and Supabase configuration. Restrict the Cloudflare widget to the staff host. The server checks origin, action and hostname. Never expose secrets in client code. Keep access disabled until a real challenge and rejected attempts are tested on the intended hostname.
- Before public release configure edge request limits on sign-in and availability, protect the hosting origin, enforce MFA for privileged accounts, review logs for sensitive data, and test restore and rollback. Keep existing DNS unchanged during preview.

## Guest and front desk preview
The guest site points to the existing external reservation pages. Test links without completing a transaction. The staff snapshot shows confirmed allocation starts and ends for three Arkansas calendar days. A failed or partial schedule query is displayed as unavailable. This is a point-in-time schedule, not a dispatch or clearance control. See DESIGN.md for reference decisions.

## Original campground map
The matching March 2026 original artwork is used at its full 2:1 aspect ratio; hotspots are defined in public/map-data.js. Preview photos are property-owned original-site category examples, not verified individual site photos. E/F bed-layout assignment remains unconfirmed. Shared facilities are informational and never report lodging availability. Before domain cutover, archive the original artwork and category photos locally and replace CDN URLs; the current preview uses the original site's CDN. The selected unit and valid dates are shareable; Peek remains the booking destination until named inventory and native booking are reconciled.
