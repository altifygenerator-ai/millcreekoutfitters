# Stripe hold, attempt and receipt transaction - isolated review

This is a disposable SQL fixture only, stacked on the combined Mill Creek
review draft. It proves a proposed sequence against the existing reservation
lifecycle in PGlite. **It is not a production schema, migration, durable queue,
payment adapter, API, live configuration or approval of a longer hold.**
No credentials, Stripe calls, real bookings, provider payments, refunds,
customer data or production settings were used or changed.

## How to run

Run `node --test test/stripe-review-disposable.test.mjs` after installing the
repository's existing pinned development dependencies. The test initializes an
in-memory PGlite database with the same existing migrations, starts a
transaction, explicitly sets a fixture-only marker, and loads
`docs/sql/stripe-review-disposable.sql`. The SQL rejects an absent marker or
any already-populated booking/resource/customer/staff/import/payment relations.
It uses session-private temporary tables and functions, the fictitious
`acct_fixture` account, and explicit `livemode=false`; only the fixture's
database owner executes it. No new application role grants are present.
The test creates fictitious customers, resources, terms and payment evidence
inside the transaction, then rolls everything back and checks the real
fixture tables and review structures are empty.

The marker and synthetic account are misuse guards, **not authentication or
production access-control mechanisms**. Never apply this file to a hosted
database or move it into the production migrations directory. The existing
migration and ordinary 15-minute hold behavior are unchanged.

## Review sequence

1. The actual existing `mc_create_hold` creates a 15-minute reservation hold;
   the existing manager-only `mc_set_booking_terms` records fixture terms.
   Stripe Checkout Sessions cannot expire in less than 30 minutes. A
   prototype-only owner-reviewed window is checked for at least the provider
   minimum plus a one-minute local buffer, and must end before the first
   reserved interval. The example test uses a 32-minute provider window
   and a 35-minute local hold, deliberately bounded by a 45-minute fixture
   maximum. **These durations are synthetic test values, not recommended or
   approved operating policy.** A native booking must still be held and
   unexpired; an expired or released booking cannot be resurrected. The
   existing advisory and booking row locks, expiration routine and overlap
   exclusion constraint are reused in the fixture. No ordinary hold is
   globally lengthened.
2. A single immutable attempt stores the exact booking, manager, currency,
   approved deposit, Session expiration, reviewed hold, full current
   booking/balance/allocation snapshot, and stable UUID-derived idempotency
   key. This narrow prototype accepts only a first native deposit with no
   existing payment or posted store charge. It rejects Peek/other external
   origins and any matching staged import reference. A complete real
   ownership/reconciliation gate must still be implemented. Every attempt
   state in this fixture is unresolved; a unique booking constraint prevents
   another attempt from bypassing a pending, captured or ambiguous one.
3. The hypothetical create transition re-checks the held snapshot and provider
   time window before moving prepared to creating. A repeat/unknown create
   result requests reconciliation, not another provider call. Bind a unique
   simulated Session ID only to its own attempt, exactly once. An exact retry
   returns the existing identity; a different Session ID is a conflict.
   A late creation result can be preserved in manual review without releasing
   or extending any inventory to match it.
4. A synthetic verified event is correlated with its exact attempt and bound
   Session ID. Exact event ID plus immutable allowlisted evidence is stored
   in one transaction with, at most, one captured-funds **review candidate**
   per attempt and unique provider PaymentIntent/Charge. Duplicate event
   IDs and separate completed/async-success notifications cannot create
   additional candidates. Conflicting IDs or captured amounts, unknown
   Sessions, missing capture proof, and failure/expired/unsupported events
   are review-only. Snapshot changes or expired local holds can never
   produce an eligible settlement recommendation.
5. Eligible exact capture evidence is classified `eligible-ledger-review`;
   changed/expired evidence is classified `changed-booking-review` or
   `late-capture-review`. A late capture must be retained as a financial
   review even if an existing hold was released and another booking already
   owns the dates. The tests prove no rebooking, allocated inventory
   reclamation, payment ledger posting, refund, confirmation, or customer
   outbox entry occurs. Insert of candidate and receipt rolls back together.

The proof ends at review. Temporary attempts, receipts and candidates are
**not durable across production processes or even the local session**. The
fixture does not verify actual Stripe signatures or retrieve any Stripe
object. Its `p_verified` and `p_capture_verified` flags are synthetic assertions,
not sufficient evidence in a runtime API. Real server code must validate
signature over raw body, account/mode, and current exact Session, PaymentIntent
and Charge with the pure planner's full guards in
`lib/stripe-booking-plan.mjs`.

## Remaining engineering and approvals

- Independently design and review the actual hold window, late/async payment
  rules and timeout behavior with the owner; keep current holds and Peek
  flow until then. Ensure every payment, cash, terms-change, expiry,
  cancellation, inventory-release and posted-charge path is interlocked
  with unresolved attempts in one shared locking protocol. The existing
  terms function is unaware of the fixture attempt; one test detects
  its changed terms via snapshot comparison rather than pretending the
  existing application has a lock-aware payment ledger.
- Design durable private, environment/account-scoped attempt, receipt and
  candidate tables in a separately reviewed SQL migration, immutable fields,
  role/RLS rules, complete authoritative native provenance and rate/tax
  approval references, and a persistent manual review state machine.
  A receipt must record whether processing finalizes or requires retry;
  it cannot count an unprocessed event as settled. Only an approved
  reviewed closure may release an unresolved attempt; never generate a
  second checkout simply because a request failed or timed out.
- Implement authenticated server-only hold/attempt/checkout APIs, stable
  request parameters and account-specific credentials; sandbox provider
  Session binding and raw signature/current financial object verification;
  require a real signed event and independently reverified captured funds.
  Record actual approved payment, receipt, attempt result and audit in
  a single PostgreSQL transaction under the shared lock, and only then
  consider the existing staff confirmation and insurance workflows with
  an authorized actor. Never use a simulated staff identity.
- Repeat the exact fixture safety checks on a disposable real Postgres
  integration environment with two concurrent connections. PGlite verifies
  the SQL sequence, overlap and rollback, **not concurrent isolation or
  crash-surviving durability**. Run real Stripe isolated sandbox cases with
  signed event replays, delayed payments, failed creation, capture/expiry,
  provider timeout, refunds/disputes and recovery. No connection to actual
  Peek reservations or production payment data is authorized by these files.
- Reconcile actual live Peek reservations, capacity and collected balances,
  finish verified owner terms/rate and tax decisions, test actual auth
  and checkout separately, and get explicit permission for production
  credentials/cutover. Retain existing Peek/vQuip until approved release.

See also `STRIPE-BOOKING-REVIEW.md` for current API references and payment
verification details. No production or provider change was made.
