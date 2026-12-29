# Store cart and cash ledger review

The staff-only store cart, disabled unless both MCO_ENABLE_STAFF_READ and
MCO_ENABLE_POS_REVIEW are explicitly enabled, reads an owner-reviewed
versioned merchandise catalog. It shows SKU, price, available stock in the
snapshot, explicit tax rate and integer-cent totals. The only browser API is
GET; no product, stock, sale, payment, booking or customer data is written.

The candidate SQL is in docs/sql, not the production migration directory.
One active catalog version, approved by an active owner, must match the actual
product price and tax category. Missing or changed prices, inactive items and
unknown tax are excluded. A zero-tax rate must be explicit; no taxes or
inventory values are inferred from Peek. The read RPC is manager/owner only,
service-role access only; no browser grants. Actual supplier inventory, tax
treatment and cash-handling permission remain owner decisions.

An entirely separate synthetic cash transaction proof validates the exact
catalog version, staff actor, product prices, available stock, integer tax
per item line and exact total before invoking the existing native cash sale
function. It records the amount due as the only payment and retains cash
tender/change as audit evidence. No booking linkage, Stripe, refund or
outbox action. Exact retry recognizes the existing paid sale and payment;
it cannot decrease stock or post a second ledger item. Changed receipt
identity, amount, stock or reviewed price is rejected. This write function
has no runtime or browser grants, no API or UI, and is never run against a
hosted database.

The private review user interface does not promise availability, reserve
stock, record cash receipt or communicate with a customer. Future cash
posting needs immutable approved catalog versions, independent current
inventory, actual staff authorization and business tax confirmation,
backend-confirmed quote/receipt reconciliation, proper durable actor and
idempotency discipline across all sale/refund paths, and two-connection
PostgreSQL tests. Card checkout / Stripe POS is separate. Keep all production
flags disabled, and no financial data or real goods change in this review.
