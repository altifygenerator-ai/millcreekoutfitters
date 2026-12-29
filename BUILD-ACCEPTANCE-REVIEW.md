# Build acceptance checklist — review only

This is a requirements-to-code assessment, not a production readiness claim.
Both design alternatives have identical guest and operational functionality.
The existing booking provider continues to take real reservations.

| Requirement | Review state | Remaining acceptance |
|---|---|---|
| Original branding, photography, page hierarchy, mobile layout | Preview | Design selection; original route and content acceptance |
| All original sitemap entries | Static route and navigation coverage | Owner-approved legal/consent treatment, final canonical SEO and cutover |
| Original map, 20 named lodging units, 10 facility hotspots, photos/details | Preview | Verified unit-specific photographs where needed; confirm exact E/F layout |
| Date-based red/green availability, map + date-first search | Tested on synthetic complete snapshots, unknown on incomplete responses | Reconcile current existing reservations and enable verified inventory; test live no-overlap |
| Cabins and RV/tent booking, ATV/tour and package/group booking | Existing provider links; native single-unit quote/hold proof | Committed checkout, group/shared resource coordination, tent and rental/tour timing |
| Specific site lock-in, cancellation/waitlist, staff holds/manual changes | Database/planner foundation | Exact fee/policies, working staff UI and tested live workflows |
| Dynamic rates, deposits, taxes | Exact-option and dynamic price review logic | Approve current rates/deposits/tax and discounts, minimums, and cancellation policy; activate only reconciled data |
| Calendar and double booking | Read-only operational preview; transactional isolated hold tests | Real current data, maintenance blocks, shared vehicle/guide capacity, monthly/hourly views |
| Peek migration and balances | Staged review | Current export/reconcile exact references, allocation, balance/payment ownership, never charge twice |
| Stripe checkout, payments, balances, refunds and POS | Isolated plan/SQL tests and staff review cart | Verified merchant connection, signed webhooks, sandbox checkout, staff POS/card reader, refunds/reconciliation |
| vQuip | Incoming diagnostic tested; outbound/inbound review planners | Direct supported outbound API, asset IDs, policy/waiver/driver verification and full lifecycle test |
| Admin/staff | Protected read-only calendar, migration, content draft, local POS and lodging procedure review | Individual approved roles, live sign-in and permission tests, complete create/move/cancel/return/checkout, inventory and price management |
| Editable website | Seven core-page headline/intro/main-photo and tour visibility proposals | All original page/body/card/media slots, safe uploads/video, versioned publication with approval |
| Guest communications | Existing contact and social links | Secure form, transactional emails/reminders/abandoned booking/waitlist, branded communication test and approval |
| External channels | Foundation | iCal import/export and conflicts, Airbnb/VRBO validation |
| Reporting/customer history | Schema and staged review | Complete revenue, occupancy, source, tax/refund, customer/waiver and balance reports |
| Security | RLS/schema tests, protected staff/auth and Turnstile design | Actual MFA, staff provisioning, Cloudflare limits, secure origin, backup/restore/rollback, production end-to-end sign-off |

No provider credentials, booking records, live payments or private customer data
are included in this review. Do not enable real booking, payment or messaging
until acceptance gates pass; do not change DNS or discontinue Peek prematurely.
