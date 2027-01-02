# Exact lodging quote → persisted hold review

This is an isolated candidate, not a production migration or an enabled booking
endpoint. `docs/sql/exact-quote-hold-review.sql` refuses to initialize without
an empty fixture and explicit marker; the test creates a fresh disposable
PGlite database and closes it. The private schema intentionally grants no
browser or runtime access. No real owner approvals, booking, customer,
availability, price, payment, service, or provider has been touched.

## What the test proves

- The actual exact-option calculator produces and re-verifies a synthetic
  two-night whole-option quote ($123.45 rather than the unrelated $199.98
  nightly calculator). The database receives it in a private reviewed quote
  record tied to an explicit owner plan and named physical unit. The source
  version/hash, approved terms, full amount and tax/deposit breakdown,
  allocation, time window and quote hash are retained. The fixture database
  owner seeds the approved evidence; neither a guest nor a staff-supplied
  hash is authorization.
- The candidate bind routine takes only the stored quote ID and a fixture
  actor. It requires manager/owner, rechecks the owner plan, capture and
  inventory ages, verified named resource, capacity, turnaround and the
  exact half-open interval. It uses the existing advisory lock, expiry
  routine and exclusion constraint. A conflicting hold rolls back the
  entire insert, including audit and binding. The initial 15-minute hold
  and its exact snapshot survive commit; retry returns the same ID without
  extending expiry or changing terms. Legacy terms drift and expired quotes
  bound to ended holds cannot silently resurrect or reprice a reservation.
- Full price, separate tax lines and booking deposit remain separate.
  No payment or outbox entries are created; no Stripe session, checkout,
  customer communication, Peek or vQuip operation is involved.

## Deliberate restrictions and open gates

Single primary cabin/campsite line and exactly one uniquely identified
physical allocation only. Additional options, multiple units, vehicles,
security deposits, combined packages and dynamic rates have no hold
adapter here. No provider-sourced numbers are embedded. Tests are synthetic,
including role and source assertions; hashing does not independently
authenticate data. Approval/quote evidence is seeded by the fixture
database owner, not via a production approval interface. The SQL does not
recompute JavaScript canonical SHA-256; the trusted server will need to
independently regenerate/verify exactly that canonical quote and evidence
before storing it, and enforce immutable quote/version rows.

A production design still needs current complete Peek inventory/source
projection, durable immutable authenticated approval and quote creation,
server-owned authenticated actor/role selection, atomic verification of
reconciled external booking ownership and allocation changes, real
PostgreSQL concurrent sessions, row-level security and minimal grants,
all legacy mutators interlocked with the binding, and a verified
checkout/receipt path. Existing legacy terms/calendar/payment/cancellation
functions are not made quote-aware by this draft; in the fixture a changed
hold is detected on retry, not protected from all legacy writes. The
`rate_snapshot` object is an isolated candidate format; every runtime reader
must be reviewed before any schema is adopted. The existing Stripe review
fixture is separate and does not consume this binding. Neither the 15-minute
hold nor any longer provider-compatible expiry has been approved for live use.

Do not deploy, grant, enable or use this candidate with real reservations.
Run `node --test test/exact-quote-hold-review.test.mjs` for the local proof.
