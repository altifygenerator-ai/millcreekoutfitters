# Mill Creek launch acceptance checklist (Jan 2 review)

Source: original December booking and rental platform request, later map/POS
requirements, and December 27 build-scope review. This document is a review
checklist, not a claim that a preview is operating a live business.
The client must select the final guest design before merging guest-facing
design changes. Existing Peek and domain stay intact until approved cutover.

| Area | Review candidate / evidence | Before live use |
|---|---|---|
| Guest site | Original-language photos and copy, preserved original map and detail route; A/B design options separate | Client selects design; exact original route/SEO parity, legal/terms, site-specific photo identity and mobile checks |
| Campsite map | Original artwork, verified hotspot identifiers, availability logic and blocked/unknown status fail closed | Fresh exact named unit assignment, real blocks/dates and selected design deployment |
| Booking | Exact-option price and deposit snapshot, native hold/availability and race fixtures | Current Peek inventory, existing bookings/balances, pricing rules, actual checkout and shared UTV/tour/combined resource validation |
| Dynamic pricing | Versioned seasonal, weekend, holiday and demand calculations; protected prior agreed prices | Owner rates/floors/ceilings, holiday and occupancy basis, approved effective dates |
| Calendar | Staff native calendar and Peek migration review | Verified actual imported blocks, named resources, reliable actual refresh, staff create/move/hold/maintenance workflows and approved cutover |
| Arrival/return | Native lodging arrival/completion review and vehicle insurance safeguards | Staff identity/roles, operational mutation permissions, actual rental handoff/return and waiver proof |
| Payments | Isolated Stripe SDK signature and native persistent hold/receipt reconciliation; source ledger and period comparison | Actual Mill Creek sandbox and merchant authorization, hold-expiration/end-to-end test, live controlled pilot, deposits/balances, refunds/disputes, tax/fee/settlement mapping |
| POS | 16 source retail prices, opening count worksheet, cart, tender/change, native isolated cash sale and returns, original receipt proof | Confirm actual stock/variants/tax; measured gallon transactions, authenticated cash/card sales/returns, Terminal device, receipt delivery and daily cash reconciliation |
| CMS | Private introduction drafts for all 24 authored static pages, 21 exact main-photo controls, 65 section/card/FAQ/gallery slots and private photo attachment; draft preview and isolated publish/rollback proof | Remaining body/list, held policy and video coverage, hero/photo promotion where supported, real private storage and immutable release, authorized public publish and rollback |
| Reports | Recorded payment/refund buckets, completed-period comparison, rental activity/resource breakdown, CSV ledger export | Reconciled all-period source coverage, exact per-category/resource charges and cash allocation, tax/fees/payout reports, denominator-based occupancy/utilization, expenses/profitability, PDF/automatic delivery if needed |
| Customers and waitlist | Native waitlist review; imported identity/order review | Actual verified customer record and waiver history, staff authorized edit/notes, proper manual/online conversion and consent |
| vQuip | Authenticated diagnostic webhook and isolated planner, cancelled vendor test records | Vendor-supported direct reservation lifecycle and verified coverage; no vehicle release without insurance/waivers, existing Peek continuity |
| Communications | Booking/reminder/outbox groundwork | Approved sender/domain, branded templates, controlled delivery/opt-out, abandoned booking and reminder timing; no guest emails enabled |
| Channels | Existing provider remains the authority | Verified optional exact-unit Airbnb/Vrbo links and cutoff/double-booking policy; no guessing |
| Security/recovery | Protected review gates, read-only roles, native isolated cases | Actual staff accounts, Turnstile/domain/edge settings, rollback, backup/restore, approved production scope and no vendor cancellation before reconciliation |
| QuickBooks | Optional downstream bookkeeping; category and tax mapping review | Use official Stripe connector if chosen, confirm accountant mapping/cash and avoid duplicate posts; not required to run PMS or POS |

For every final launch item, retain the exact tested commit, explicit
environment, actual provider/account identity, source snapshot/readback,
owner decisions and operational rollback. Preview-only tests use synthetic
data, not an authorization to change hosted schema, publish copy, accept
bookings, collect money, send emails or switch the domain.

**Stripe sandbox readiness:** verified correct test merchant access; local CLI-forwarded signed receiver and synthetic native booking runner staged (see STRIPE-LOCAL-SANDBOX-REVIEW.md). Actual test key, CLI signing secret, return preview and real sandbox event proof still required; no public webhook or production activation.
