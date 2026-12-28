# Exact staged-option pricing review (offline, isolated draft)

## Scope and safety

`lib/exact-option-quote-review.mjs` is an offline owner-review calculator for an
explicitly approved version of exact staged source options. It is not a
reservation quote endpoint, inventory search, booking/hold workflow,
payment adapter, schema migration, or live price feed. It is not imported
by any guest, staff, provider, or payment runtime. It performs zero network
requests or writes, never claims availability, and every result sets
`bookingAllowed:false`, `paymentAllowed:false`, `providerCalls:0` and
`automaticWrites:false`.

The existing native `mc_quote` SQL computes simple nightly/hourly rates by
resource and dated rules. A staged `live-price-matrix.csv` row instead
describes a particular product, exact duration label, option, displayed
price and possibly a displayed deposit. The row does not by itself
establish whether taxes, added fees, the quantity basis, booking payment
deposit, damage/security deposit, extra-guest requirements, pet policies,
cancellation, or an eventual refund apply. Do not divide or interpolate
these amounts, treat them as hourly/nightly amounts, or set unknown
deposits to zero. Source export ages and staging ingestion timestamps do
not establish current pricing. No actual private rates or terms are
embedded in this draft.

Run only isolated synthetic fixtures:

```sh
node --test test/exact-option-quote-review.test.mjs
```

## Versioned evidence contract

All source, approval, inventory, ownership, and clock evidence below must
eventually come from a consistent authenticated server projection. These
helpers cannot verify provider credentials, authenticate a staff member,
prove that a source export is complete, verify that a rate is legally
approved or available, or establish proof of payment. An arbitrary
client-supplied hash, flag, or approval reference is not authorization.

1. `inspectExactRateSource(source, nowIso)` accepts only existing staged
   Peek pricing envelopes with the specified row fields. Require a
   separately verified complete provider export manifest, exact row count
   and a fresh UTC capture timestamp within six hours and matching the
   Arkansas-local snapshot day. A source row's ingestion time is not the
   capture timestamp. Mixed batches, malformed prices, duplicated
   references/case-folded option keys and missing verification fail closed.
   The SHA-256 fingerprint binds the canonical exact source row labels,
   stable staged IDs, amounts, deposit displays, and manifest. A new or
   changed capture requires a new reviewed source fingerprint.
2. Prepare a plan with a stable version and integer revision, that source
   fingerprint, explicit USD, inclusive/exclusive local effective dates,
   and the exact selected product/duration/option labels (trimmed, no fuzzy
   or nearest-duration matching). An explicitly approved rule identifies
   whether a source row price covers one whole duration option or must be
   multiplied by quantity; a whole-option rule requires exactly one unit.
   Neither case multiplies a row price by the number of nights/hours.
   Deposit basis is approved independently, as whole-option or quantity.
   Each selected row needs a numeric displayed deposit and its explicit
   purpose (none with actual zero, booking-payment, or security-only).
   Unknown deposits cause a block, including on an add-on. A booking
   deposit is a prepayment, not another charge; a security-only deposit
   is reported separately and never added to rent or assumed collected.
3. Explicit term references identify immutable owner-reviewed versions of
   tax, fee, deposit, payment, refund, security, duration, and capacity
   policies. The helper does not invent policy text, eligibility to charge,
   release conditions, refund amounts or legal tax obligations. Tax
   classes/rates and selected line applicability are explicit: each tax is
   calculated separately on that approved pre-tax option line and rounded
   half up in integer USD cents. No tax-on-tax or provider-specific fee by
   default. A fee policy must explicitly confirm no additional fees or
   that all applicable fees appear as approved exact source options. No
   arbitrary fee injection or invisible surcharge. Until treatment is
   confirmed, the owner cannot rely on this calculator.
4. `fingerprintExactRatePlan(plan)` hashes the canonical version and all
   rule/term/source fields. The future owner approval adapter must persist
   and verify the actual owner role, immutable evidence/revision and audit
   record. For isolated tests only, the hash is generated in the fixture.
   Reapproval is required if plan content or its source fingerprint changes.
   Unknown fields and unsupported rule envelopes fail closed.

## Supported isolated quote shapes

A reviewed primary option may specify a positive approved quantity,
unambiguous explicit night/hour duration, permitted local start/end clock
times, and named exclusive resource requirements. The explicit rule
duration and option scope must agree with a clear source label. A source
row is selected by exact product/duration/option, not guessed by text
search, a nearest match or reconstructed base rate. Night count uses
America/Chicago local dates (including DST); hourly choices use exact
minutes and reject DST wall-clock disagreement. An entire stay must be
inside the approved effective date window. Quantity and participant
counts are explicit, and guests per named allocation must respect both
approved min/max and verified resource capacity.

An approved additive option must belong to the same exact product and
duration as its approved parent, respecting that parent's required and
allowed options. Quantity is one, matches parent-unit count, or a
separately reviewed explicit count; no extra guests, pets, age, or
insurance semantics are reconstructed from option display text. A
verified named exclusive supporting resource can be required as a
separate allocation. The draft supports independent lodging and vehicle
selections as separate price lines with separate time intervals and
allocations, not a discounted package formula.

Mixed-period cabin/vehicle package pricing, guide capacity shared among
renters, ranged/all-day/unknown duration labels, tours, child-seat
constraints, insurance, guided conversions, and extra-guest age-based
rules require additional reviewed source contract and a separate adapter.
Even a generic approved rule cannot override these ambiguous label
families in this version. No package/insurance benefits or provider
coverage are promised. Do not reinterpret an ambiguous rate option as a
known ordinary fee. The draft intentionally declines anything outside
the narrow supported contract.

## Resource and money review

Require a recent independently reconciled complete inventory snapshot,
every exact named resource identity and group/kind/capacity,
active/verified/exclusive state and turnaround, and all existing active
and unresolved occupied/blocked intervals. Preserve unresolved external
bookings as occupied; do not infer cancellations or release inventory.
Reject conflicting existing intervals, unverified resources, duplicate
new allocations and any intersection of half-open intervals including
turnaround. A source timestamp, category count, matching product, visible
map, or overlap-free synthetic fixture is not an availability guarantee.
Shared capacity, actual fleet/guide identities, named-site assignments,
clock/turnaround variations and incomplete source integrations are
separate prerequisites for implementation.

`prepareExactOptionQuoteReview` produces an immutable in-memory snapshot
for review only: current version/source/approval references, exact
selected source row amount and displayed deposit, price/deposit bases,
approved duration and rules, requested intervals and quantities, named
allocation evidence, separate tax line amounts and USD-cent totals. The
price, booking deposit, balance-after-deposit and security deposit remain
distinct. It computes `quoteHash` from the canonical snapshot; the
helper cannot certify that a stored hash is an owner authorization or a
real payment. `verifyExactOptionQuoteReview` recomputes the snapshot
against fresh approved source and reviewed inventory, refuses tampering,
price/terms/version/allocation drift, and rechecks overlap. An unchanged
review hash does not reserve a resource, accept a payment or authorize
checkout. No production price or booking state changes are implied.

## Required follow-on (kept off production)

- Independently refresh complete Peek rate export and reservation data,
  confirm exact named units, source ownership, price options and deposits
  including the unknown displayed amounts, package/guide/child/insurance
  contracts and approved local timing, tax/fee/discount/refund and deposit
  rules.
- Persist manager/owner-approved immutable version/rate/fee/term
  snapshots and source evidence in an isolated private database, strict
  role checks, audit and update invalidation. Reconcile all existing
  bookings and preserve their owner/payment obligations. Never charge
  an imported Peek-owned booking in the native flow.
- Persist the exact quote and allocation snapshot through a transactional,
  concurrency-safe future hold with immutable rate/terms versions and
  definitive expiry; independently re-read authoritative inventory,
  validate owner approval, and lock the same resources before hold,
  receipt or settlement. Existing SQL nightly/hourly math is not a
  substitute for an exact selected variant.
- Bind the reviewed quotes/price, tax, terms and allocation snapshot to
  any future hosted sandbox checkout, webhook validation, idempotent
  booking/payment attempt and refund checks. A future separate owner
  approval, real sandbox provider tests, actual production rollout/rollback
  and domain/provider/message/payment activation are required.
