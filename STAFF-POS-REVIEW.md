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

## December 31 isolated return and receipt review

The staff cart now includes a clearly labelled cash tender/change calculator.
It uses integer cents, shows shortfall or change, clears stale cart inputs,
and never calls a payment API or posts a sale. Desktop and phone browser
fixtures exercise it via the existing staff screen. It is still review-only.

New disposable cash sales retain their original per-item price, quantity,
tax rate, rounded line tax, tender and actor in a separate no-runtime-grants
receipt record, reconciled against the native sale and cash ledger. The return
fixture in `docs/sql/staff-pos-return-review.sql` accepts only that exact
standalone cash receipt and an active owner/manager. It checks receipt line
and payment consistency, remaining quantities, exact refund total and an
explicit per-item restock decision. Partial returns use a cumulative rounding
difference; a complete return refunds exactly the original amount including tax.
Saleable goods restore stock once; damaged goods can be refunded without a
stock increase. Replaying the same request key returns its exact refund record;
changed actor, items, total, reason or receipt fail closed. Failed requests
roll back stock and ledger together. A direct legacy/native refund not linked
to the item return evidence blocks additional returns until reconciled.
The fixture verifies original prices even after the catalog changes and checks
native financial reporting for gross cash and cash refunds separately.

No receipt or refund function is callable by any runtime role; there is no
hosted migration, refund/return API, Stripe/Terminal call, customer receipt
send, booking or payment change. Fixtures deliberately use synthetic data.
Before enabling, secure live staff identity, merchant credentials/Terminal,
owner-approved catalog/tax/inventory and cash-handling procedures, authenticated
receipt/read/refund workflow, independent reconciliation and two-connection
PostgreSQL concurrency verification remain required. The existing receipt proof
is not a permission to activate or change any native service-role functions.

## Independent PostgreSQL concurrency review

The CI job `pos-postgres-concurrency` has a fresh, port-unmapped official
PostgreSQL 16.16 service container. The script refuses any non-GitHub-hosted
runner, wrong image, missing exact container ID or populated database; it
uses the container's local socket, not a configurable remote host or credentials.
It loads the native migrations and two candidate-only POS SQL files into the
empty disposable database and validates runtime grants. Independent `psql`
connections hold and contend on the actual transaction lock. A separate reader
checks `pg_blocking_pids()` before releasing the winner; tests cannot pass by
accidentally running sequentially. It verifies last-stock sale conflicts, exact
cash sale retry, rollback then competing sale, exact return retry, competing
full and partial returns, and sale after a competing return commits. It also
reconciles sale/payment/return receipt counts, stock, rounded tax refund totals,
and verifies zero customer, booking, Stripe and outbox records. Local Dot Cloud
has no native PostgreSQL server/client or Docker, so the existing PGlite unit
suite remains the local gate; independent server execution is hosted CI only.
This test does not grant runtime permissions, migrate Supabase or enable any
POS features; authentic staff posting and receipt delivery, live approved
inventory/taxes, payment/provider integration and operational approvals remain
separate.

## Read-only receipt evidence (review only)

New standalone cash sale evidence also freezes the item SKU and customer-facing
name. Those fields are captured at the sale, not fetched from the mutable
inventory catalog when a receipt is reviewed. The stable, owner/manager-only
candidate function `mc_review_pos_cash_receipt` cross-checks each original line,
integer subtotal and tax, cash payment, tender/change, linked item-return
refund totals and current refunded state. A legacy refund with no matching
return record, missing original labels or mismatched ledger fails closed.
The separate display helper rejects malformed or unbalanced data and returns
plain text labelled **REVIEW COPY — NOT A CUSTOMER RECEIPT**, with original
gross, tax, tender, change, refunds and net cash. No staff IDs or customer
data are returned. No receipt delivery, public route, live database migration,
runtime grants or operational POS flag is added. Native and WASM disposable
fixtures verify labels remain accurate after inventory changes, role denial
and partial/full returns. Actual authorized receipt read/print/delivery and
cash sale/refund posting are still required before live use.

## January 2 source catalog setup worksheet

Silas's shared Store Inventory & Retail Price List was recovered on January 1.
There are 16 exact priced rows: 14 whole-unit products and two per-gallon fuel
products. The proposed SKU labels are not existing merchant identifiers. The
actual source catalog has no opening counts or tax evidence. The private GET
endpoint additionally requires MCO_ENABLE_POS_SETUP_REVIEW and owner identity;
it is not a public storefront, inventory import or payment endpoint.

The owner worksheet lets staff enter actual opening counts and download a
review CSV while retaining blank counts as unknown and an explicitly counted
zero as zero. All rows remain HOLD and tax UNCONFIRMED. Gasoline and propane
accept up to three decimal places for pre-tax subtotal estimates, with integer
milli-gallon arithmetic and half-up cent rounding. This is only a calculator,
not a sale quote or post. No stock/tax assumptions, no production schema or
new runtime write grants. The existing native stock, sale and receipt
quantities are integers, so measured sales require a separate approved
immutable unit-scale design, actual tax treatment, stock measurement and
safe sale/return ledger reconciliation before live activation. Do not model
a gallon as a single retail item or artificially multiply inventory.

Owners must confirm exact size/color variants where stock needs separate
tracking, opening counts, tax applicability (including any fuel/propane
requirements) and how the merchant prices metered quantities. The cash
and Stripe accounting work already supports line classification in review;
do not duplicate QuickBooks postings where the official connector owns them.
