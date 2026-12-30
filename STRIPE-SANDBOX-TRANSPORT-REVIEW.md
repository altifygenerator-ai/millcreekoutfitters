# Stripe sandbox transport — integration review

The prior Stripe planner and disposable transaction proof now have a server-side
Stripe SDK transport using the pinned Node SDK 23.4.0 and API version
2026-12-16.endive. This is a **review-only branch, not a connected payment
integration or launch approval**. No real provider calls, credentials,
customer data, database changes, direct payment or production deployment were used.

- Restricted **test** key only, exact approved merchant sandbox account,
  explicit sandbox gate, Vercel preview/development only; production returns
  disabled even if the configuration is accidentally copied there. Never put
  credentials into source code or browser JavaScript. Use sensitive environment
  variables scoped to the isolated environment. Verify same-account settings
  before attempting creation, and do not reuse Horsehead's account or keys.
- The SDK Checkout Session transport requires an atomic, unique attempt-store
  reservation before POST, uses the prior immutable integer-cent plan and
  stable idempotency key, never retries an uncertain creation, and returns the
  Stripe-hosted URL only after an exact account/attempt/session binding is
  persisted. Return page is explicitly a non-confirmation review notice.
- Webhook transport uses the SDK's actual raw-byte signature verification
  with 300-second tolerance, validates test mode/account/session, reads
  the current Session, PaymentIntent and Charge, runs prior reconciliation
  guards, and persists redacted review evidence before reporting success.
  No fulfillment, ledger posting, refund or inventory releases are performed.
  Unknown, expired, failed, delayed, duplicate or contradictory events
  remain subject to the planner and persistent review. No customer PII or
  full raw event is passed to the review store.

The required **transactional attempt store is not implemented in production**.
The interface is internal only, not a request handler. It must enforce
ownership, rate/tax approval, exact persisted attempt snapshot and one
atomic reservation per booking, receipt uniqueness, canonical evidence,
and native-vs-Peek ownership using existing transaction locks. A failed bind
must preserve the attempt for reconciliation. An expired hold does not
authorize a new attempt. Implement and test the actual store, then add
authenticated checkout and raw signed webhook endpoints against an isolated
test database. Restrict success/cancel return host to the reviewed preview.
No live route is added by this branch.

Run `node --test test/stripe-sandbox-adapter.test.mjs`. Tests use genuine SDK
signature generation and verification and a simulated Stripe SDK transport,
never the actual API; fixtures mock the transactional store. Prior
PGlite checks remain separate. Before live use, obtain a current Peek source
export and authoritative assignment/balance reconciliation, actual account
authorization, approved hold/expiry/payment/cancellation/tax terms,
isolated sandbox/real database and signed replay tests, then explicit
production and payment activation approval. Preserve current Peek bookings.
