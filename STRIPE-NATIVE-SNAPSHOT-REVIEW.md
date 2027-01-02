# Native first-deposit evidence review

This draft joins the private durable fixture store to the existing exact quote
and native reservation tables inside the same transaction. It is deliberately
limited to one exact, owner-reviewed, named lodging unit with no prior payment,
sale, imported booking provenance or other attempt. It verifies the stored
canonical quote hash, approval binding, named unit, exact dates, current
allocation, booking totals and local ledger. A proposed capture also checks
the exact payment-intent identity against the native ledger, including other
bookings and retail sales. No guest-provided evidence flags are used.

The normal 15-minute hold is refused. A longer synthetic fixture is seeded only
in a disposable test database to exercise create/bind and receipt rechecks; no
operational hold is extended. This is not an approval of a live longer hold.
The quote's source and inventory freshness are checked against when the hold was
created, not assumed to establish current live Peek inventory. Real migration
reconciliation must happen before native checkout is enabled. Confirmed balance
collections, multi-unit/tour packages, POS, actual tax and deposit treatment,
late/async handling and a real Stripe sandbox remain separate release gates.
No actual provider request, runtime route, production commit or ledger posting.

## Integrated fixture proof

The native SQL test also drives the actual server adapter with real SDK HMAC
verification and mocked provider objects. It proves a single Checkout creation
under concurrent retries, exact deposit and metadata binding, rejection of
tampered signed payloads and a payment intent already assigned to a retail sale,
one accepted settlement review candidate, and idempotent receipt replay.
A second event for the same charge cannot add another candidate. The original
native booking remains held, with no payment or outbox writes. All provider
network methods are mocked; this is not a real merchant sandbox test.
