# Durable payment attempt / receipt review

Review-only; not a deployment migration. No real Stripe account, live payment,
customer communication, booking confirmation, hold extension or accounting post.
The private Postgres schema is explicitly isolated and fixed to `acct_fixture`.
The adapter's new store is tested against a file-backed PGlite database, including
closing and reopening it. It uses an advisory transaction lock, unique booking,
session, event, intent and charge identities and a durable prepared/creating/open/
manual-review state. An ambiguous request may not create a second session.
Receipt and candidate are committed together after a new snapshot check.
The only inputs to this server-side store are trusted application code; never
accept these directly from a guest form, webhook body or staff browser.

Pending for a real sandbox: a separate database and account, approved terms,
current Peek migration reconciliation, a native SQL snapshot reader that locks
and derives inventory and ledger evidence (rather than the synthetic callback
used here), a separately reviewed signed route and restricted credentials.
No live database schema, permissions or runtime entry point were changed. Do not
turn this review schema into a migration by removing its fixture guard. The
existing 15-minute hold still conflicts with the hosted Checkout expiration;
review late and async payment, expiration, retry and refund policy first.
