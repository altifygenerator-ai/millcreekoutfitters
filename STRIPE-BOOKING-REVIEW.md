# Stripe booking payment review (offline draft)

## Status and limits

The current Mill Creek system is a development preview. The existing Peek
checkout continues to own all existing Peek reservations, payments and
insurance. This change is **not** an integration, payment endpoint, migration,
configurator, SDK installation, or launch. Nothing calls Stripe, writes
operational data, creates reservations, sends messages, or accepts money.
It deliberately supports only isolated sandbox review. It adds no environment
variables, keys, API routes, database migrations or account changes.

Run the synthetic Node fixture with `node --test test/stripe-booking-plan.test.mjs`.
The review helpers are in `lib/stripe-booking-plan.mjs`; they are not imported by
any public, staff or provider runtime route.

## Current model and why a guard is required

- `mc_create_hold` requires an active staff actor and creates a 15-minute hold
  with allocation price snapshots. `mc_set_booking_terms` requires a manager,
  a valid hold, reviewed tax/deposit and no existing payment. There is not yet
  a public guest authorization endpoint or reviewed rate version.
- `mc_booking_balance` includes posted store charges, settled payments and
  recorded refunds. A staged Peek balance or historical "Paid" field is not
  an actual receipt. Existing Stripe-shaped columns and receipt/event table
  keys alone do not implement a safe payment lifecycle.
- `mc_record_booking_cash`, `mc_cash_confirm` and
  `mc_record_cash_refund` implement cash tasks, not provider settlement.
  Staff-only booking confirmation and refund functions must never be invoked
  using a fabricated staff identity or a client-supplied actor.
- Checkout Sessions require an expiration from 30 minutes to 24 hours after
  creation. The existing local 15-minute reservation hold is therefore
  intentionally ineligible. The draft illustrates at least one extra minute
  beyond the provider expiration, and must be redesigned with a safe,
  approved expiry/late-payment protocol before any actual payment. A longer
  hold is NOT deployed or approved by this proposal.

## Review contract: trusted server evidence only

All data below are fixtures or must eventually be projected by the trusted
server from a consistent, complete read of its own locked database state and
provider data. Never pass the user request payload directly to the planner.
Boolean claims here are not proof; only an authenticated, audited adapter
with real ownership/authorization checks may populate them.

- Context: explicitly `mode:'sandbox', livemode:false`, expected account ID.
  The adapter must prove the distinct sandbox account and isolate credentials
  and database; the planner cannot validate a key or account.
- Snapshot: exact locally owned native booking ID and source
  (`website`, `phone`, `walk_in` only), zero matching import records,
  complete payment and attempt ledgers, no conflicting concurrent attempts
  or unresolved payments. Keep source attribution immutable and fail closed
  on unknown ownership; never charge `peek`, `airbnb`, `vrbo`, or `other`.
  A previously imported booking must not be recategorized as native.
- `booking` carries the existing SQL column names for ID, source, state,
  subtotal, tax and approved deposit; `hold_until_epoch` is the server's UTC
  seconds projection of the existing timestamptz. `balance` projects every
  integer-cents field in the current `mc_booking_balance` function: store,
  total, paid, refunded, net paid and balance. It must come from a complete
  consistent read, not a client amount or a historical provider balance.
- Require explicit current inventory reconciliation and approved direct
  payment terms, valid allocated inventory, SHA-256 of the canonical
  allocation IDs/intervals/prices/immutable rate snapshot, and SHA-256 of
  the owner-approved terms/rate/tax/policy snapshot. These are future server
  projections (`allocationHash`, `termsHash`), not current database columns.
  A change to either snapshot makes an attempt ineligible.
- Deposit: an unexpired held native booking with all reservation allocation
  evidence; amount is the approved deposit less net payments, never more
  than the actual current balance. Balance: a confirmed native booking with
  exact posted-store and received/refunded amounts. No POS/Terminal,
  subscriptions, external-source payments, automatic refunds or saved cards.
  USD integer cents only; reject zero, already-paid, fractional, unverified,
  overpaid and out-of-range values. A zero-deposit booking needs its own
  approved confirmation workflow, not a nominal Stripe charge.

## Planner workflow

1. **Prepare**: provide a freshly generated stable UUID, exact server time,
   an explicit sandbox integration identifier with eight randomly generated
   alphabetic suffix characters, and an expiration that meets both the
   provider minimum and locally reviewed hold. Derive the immutable amount
   and request fingerprint; reserve the attempt transactionally with one
   unresolved attempt per booking and a unique account/mode key. No
   provider action is returned. Both the attempt table and transaction are
   future work.
2. **Review checkout**: re-read the attempt and booking under lock and compare
   the same fingerprint. The result is an intentionally incomplete hosted
   Checkout candidate, not an executable API request. The returned metadata
   binds exact native booking, attempt UUID and SHA-256 request hash to the
   Session and PaymentIntent. Use a stable idempotency key and exact payload.
   No promotion codes, automatic taxation or payment-method allowlist; the
   approved local terms are authoritative, not an independently altered
   provider total. Approve/test sandbox success and cancellation destinations,
   then supply their allowlisted origins in the server adapter. Never trust
   a browser redirect as payment evidence.
3. **Create later**: transition a unique attempt to creating before the
   provider call; store the exact provider Session ID. A creating or existing
   open attempt returns a review decision, not a new creation recommendation.
   If a request times out, reconcile the existing object and persisted key
   before any retry or new attempt. Stripe API v1 idempotency keys are not
   permanent (they can be removed after 24 hours); durable local uniqueness,
   not a provider idempotency cache alone, prevents repeated charges.
4. **Receive later**: webhook route must validate the Stripe signature over
   raw bytes before parsing/processing, prove the account/mode, and retrieve
   current Session, PaymentIntent and Charge from that same sandbox account.
   Verify the signed event's exact Session, local attempt, metadata, expected
   amount/currency, expiry, current complete/paid state, and exact succeeded
   PaymentIntent with matching amount received. Its latest Charge must be
   fully captured and neither refunded, disputed nor under review. Handle
   both Checkout completed and async-success events; unpaid completion,
   asynchronous failure, expired, refund/dispute and unknown events remain
   review-only. Do not post payments from the return page or from metadata
   alone. Credential-less fixtures do not prove real signature verification
   or actual provider object contracts.
5. **Settle later**: the draft only emits an atomic-settlement *review
   recommendation* if independent evidence agrees. A future transaction
   must lock the booking using the same advisory/row locking as existing
   lifecycle functions; re-check ownership, current allocations, rate/terms
   snapshot, balance, expiry, account/mode and the attempt/receipt ledger.
   Atomically record provider payment by PaymentIntent ID, mark the attempt
   settled, audit, and finalize the event receipt. The exact event ID protects
   against delivery retries; the exact provider payment ID protects against
   distinct completed/async events representing one payment. An ingest
   receipt alone is not a processed receipt. Review failed/expired and late
   paid attempts without guessing or reactivating inventory. If funds were
   captured after local expiry, record factual evidence in a manual
   reconciliation queue, protect against duplicate capture and review the
   refund/allocation situation; absolutely no automatic confirmation,
   rebooking, cancellation or refund. Never reuse a held cash-confirmation
   RPC with a fake staff identity.

## Before a real Stripe connection or native launch

1. Reconcile fresh Peek orders, named units and allocations; preserve all
   existing Peek collected/pending money and future stays. Configure a
   restricted sandbox database and native ownership evidence only.
2. Obtain owner-approved current rates, deposits, tax, cancellation, payment
   timing, hold duration and treatment of delayed payment methods. Resolve
   any conflicts before creating a quote or using a native payment.
3. Add versioned private attempt and event processing state with RLS and
   explicit restricted server roles, immutable session/account/mode and
   payment bindings, audit and transactionally enforced one unresolved
   payment per booking. Current `mc_payment_events` provider/event key and
   `mc_payments` provider/external ID need explicit environment/account
   isolation and processed vs review states before hosting. Test crash
   recovery, same-event and same-intent redelivery, asynchronous paid/fail,
   late-paid expiry, refunds/disputes, and concurrency with cash, store
   posting, booking changes and cancellation in an isolated fixture.
4. Add authenticated rate/quote/hold/checkout endpoints, current bounded
   authorization, rate limiting, secret isolation, approved return pages,
   and certified Stripe webhook adapter; no return/status page can post
   a payment. Use the supported Stripe-hosted Checkout Sessions API and
   current SDK/API version pinned and tested in a separate sandbox. No
   Connect/platform fees are assumed.
5. When credentials become available, configure a least-privilege restricted
   key and webhook signing secret directly in the hosting service's sensitive
   variables, never repository, browser bundle, logs or chat. Test the real
   hosted flow, exact merchant account/mode and signatures on sandbox-only
   bookings. The sandbox database/account must be independent of Peek and
   production. Production requires separate approved credentials, webhook,
   live configuration, rollout/rollback and actual end-to-end test plan.
   Customer communication, insurance, provider, domain and payment activation
   remain separately approval-gated.

## Official technical references

- Checkout Session creation and expiration:
  https://docs.stripe.com/api/checkout/sessions/create
- Checkout fulfillment (including asynchronous events):
  https://docs.stripe.com/checkout/fulfillment
- Webhook signatures and event delivery:
  https://docs.stripe.com/webhooks
- Idempotency key retention and identical-parameter requirement:
  https://docs.stripe.com/api/idempotent_requests
- PaymentIntent and latest Charge capture / refund / dispute state:
  https://docs.stripe.com/api/payment_intents/object
  https://docs.stripe.com/api/charges/object
- Separate test sandboxes:
  https://docs.stripe.com/sandboxes
