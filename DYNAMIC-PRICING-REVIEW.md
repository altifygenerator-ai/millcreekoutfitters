# Owner-controlled dynamic pricing review

**Review-only draft.** The existing exact option/duration source review is still
the authority. No business rates, holidays, occupancy targets, fees, tax or
booking policies are invented. No live quote, availability, provider call,
payment, database migration, API, customer communication or pricing activation
is added. This module is not imported into a public or staff runtime route.

Run `node --test test/dynamic-pricing-review.test.mjs test/exact-option-quote-review.test.mjs`
in the existing repository. All fixture names, percentages, dates, amounts and
approval references are synthetic; they are not Mill Creek's rates.

## What the module does

`prepareDynamicOptionQuoteReview` invokes the existing
`prepareExactOptionQuoteReview` first, unchanged. If that fails, the dynamic
layer cannot bypass it. This preserves exact source option/duration, currency,
complete fresh source and inventory, reviewed exclusive allocations, overlap,
capacity, taxes, fees and deposit/policy requirements. Packages, ambiguous shared
capacity, insurance and special occupancy still require separate source review.

The new plan is a versioned USD overlay tied to the base source hash and exact
owner-reviewed base plan hash, with its own reviewed effective interval,
reference, revision and immutable approval fingerprint. Its review clock and
approval time must be consistent with the base plan. No plan or option can
silently change after approval. A real owner identity and approvals are future
server responsibilities: these fixture fields are not authentication.

Only *new uncommitted native review* is accepted. The caller must explicitly
assert that no existing reservation ID, accepted quote or payment exists.
Never send an imported Peek, Airbnb/VRBO, held, confirmed or previously paid
reservation to the dynamic price engine. Existing bookings' accepted
price/deposit/terms snapshots must remain authoritative regardless of later
rate-plan revisions. The base immutable snapshot is retained in every dynamic
review result. The output and nested records are frozen and hashed; a
reverification helper compares the exact current output rather than rewriting
the prior snapshot.

## Owner-controlled rule contract

The scope lists exact approved primary-rule IDs only; add-ons and out-of-scope
options keep their exact reviewed source price. Each scope row requires:

- exact base rule ID;
- date basis (`option-start-local-date` or `uniform-service-dates`);
- explicit minimum and maximum allowed **unit option cents**;
- `reject` or `clamp-adjustments` for an otherwise eligible adjusted amount
  outside those bounds. A source base already outside a new bound is always
  rejected rather than silently changed.

Rules each carry an ID, exact base rule ID, category, owner-controlled integer
priority, exclusive-end local date window, adjustment, source/owner reference,
and any applicable weekday or utilization condition. A weekday rule chooses
explicit Arkansas weekday numbers (0 Sunday, 6 Saturday); weekend is simply an
owner-reviewed set such as 0 and 6. Holiday windows are explicit dates chosen
by the owner; no unapproved holiday calendar or assumed rates are inferred.

**Precedence is fixed and visible:**

| Highest to lowest | Meaning |
|---|---|
| Override | A reviewed exact fixed-unit price for an explicitly dated option. |
| Holiday | A dated owner-reviewed holiday rule. |
| Occupancy | An explicitly reviewed utilization band, with current verified capacity and provenance. |
| Weekday/weekend | A date window plus explicit weekday set. |
| Seasonal | A date window for a reviewed exact option. |
| Source base | The unchanged exact source price when no rule applies. |

Only the highest category's highest priority can apply. A tie at the winning
category and priority blocks the review. Adjustments never stack. Every
selected rule, dates, basis, priority, provenance, base amount, raw adjustment,
bound decision and final amount appears in the review snapshot. The base
approved scope can contain options with no new dynamic rules: they simply
remain at the exact source price in the approved window.

The source price is the **whole sold duration option per approved quantity**,
not a guessed nightly or hourly tariff. A fixed integer-cent unit amount or a
signed basis-point delta is applied once per whole option unit, then multiplied
only by the base rule's explicitly reviewed quantity basis. Positive and
negative percentages use integer arithmetic, half-up rounded at the adjusted
unit amount. A multi-night option with the explicit start-date pricing
contract uses that local start date. A uniform-service-dates option must have
the same winning rule for every service date (checkout day excluded); mixed
seasonal/weekday/holiday rules require a new whole-option source/owner review.
Never divide an exact two-night or half-day option into invented nightly or
hourly prices.

Separate tax lines are recalculated at their existing approved rates,
half-up per line, using the modified amount. Every displayed deposit, booking
payment deposit, refundable/security deposit classification, fee membership,
tax policy, payment/refund/capacity/duration terms and explicit add-on remains
unchanged. A discount which would make an approved booking deposit greater than
the new line total is blocked, not secretly reduced. No provider fee,
additional fee, promotion, tax, deposit or other policy is introduced.

## Occupancy bands are verified blocked-unit utilization, not sales demand

The supported metric is `whole-option-blocked-exclusive-unit-ratio`:
for the selected base rule's guest-counting requirement **group and resource
kind**, count distinct active, verified, exclusive units with an existing
reconciled blocking interval overlapping the full option plus each unit's
turnaround, divided by the active verified exclusive unit count. This is an
availability-pressure metric, not guest occupancy, sales, revenue, predicted
demand or an assumed external booking count. Holds, maintenance and external
blocks are included when present in the reconciled existing-block snapshot.
The new proposed selection itself is not counted.

The exact base already rejects incomplete, stale, mixed or inconsistent data.
A potential occupancy rule additionally requires an explicit complete,
source-verified native/external reconciliation provenance reference, exact
current inventory verification timestamp (at most 15 minutes old) and
canonical hash of the same complete resource/block snapshot. Require a
reviewed minimum denominator and an explicit lower inclusive/upper exclusive
basis-point band. Compare exact rational counts; the displayed floored basis
points are not used to round a tier across a threshold. Missing/stale proof or
too few verified units blocks that potentially applicable dynamic quote; it
does not silently revert to some other rate. Tier tests show counts, bounds and
source reference. Use this only when the owner explicitly agrees with this
metric. A true demand/booking-occupancy metric would need a separately verified
source contract distinguishing reservations from holds/maintenance/turnaround.

## Exact owner interface and deployment integration still required

1. Reconcile all actual native/external inventory, source bookings and
   ownership; retain existing Peek inventory and accepted pricing. Obtain and
   approve a fresh exact option-rate source, named resource capacity, tax,
   deposit, fees, cancellation/refund and payment terms.
2. Add an authenticated owner-only pricing review page with the exact source
   options and whole-duration charge basis read-only, not editable free-text
   rates. Keep plan drafts and approved versions separate. Show date basis,
   effective period, explicit category/priority, rule dates, weekday selector,
   fixed cents or percentage, minimum/maximum bound mode, scope, source
   reference, and explicit utilization metric/provenance/minimum-unit threshold.
   Display the winning rule and before/after option/cents/taxes/deposits/terms,
   nonstacking precedence, mixed-date errors, source freshness and a preview-only
   comparison for synthetic/future selections. Do not offer a live activation
   button until the data, rule, role and booking lifecycle are approved.
3. Persist versioned owner approvals and exact immutable base/dynamic quote
   snapshots in a private durable server-only store with authenticated
   owner/manager guards, audit and transactional validation. Do not accept the
   review booleans or approval references in a browser request. A new revision
   requires a new approval and never reprices existing accepted or held
   reservations. Preserve legacy accepted source amounts as-is.
4. Wire only a fully reviewed, authenticated server quote/hold path to the
   exact pricing and dynamic review logic, re-evaluate fresh source, occupancy
   and availability under the existing shared inventory lock, store immutable
   versions and cents at hold acceptance, and bind exact stored amounts to
   later payment requests. Requotes must obtain fresh explicit acceptance;
   never change the stored price of a pending/accepted reservation or captured
   payment. Test races with concurrent inventory, term amendments, expiry,
   cash/Stripe and external imports. This draft is pure logic, not a verified
   transactional booking path.
5. Confirm actual provider accounts, current rates, tax/terms and owner
   approval, and perform isolated end-to-end testing before authorizing
   production availability, native booking or payment. Configuring this
   overlay must not enable public checkout, Stripe, new provider sync,
   automatic customer messaging, or cancel the existing Peek service.
