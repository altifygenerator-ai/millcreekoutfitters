# Native staff ledger review

Owner/manager-only candidate with selected inclusive Central Time dates (at most 31, through today). One stable read-only SQL snapshot groups native payment and refund rows separately by reservation vs sale and cash vs Stripe. Gross is based on payment creation and current succeeded/refunded states; refunds on refund creation, including refunds of earlier-period payments. Negative net for a refund-only period is legitimate. Pending and review counts are separate and not included in gross; failed entries excluded. Not revenue, tax, settlement or profit, and not a provider/Peek reconciliation. No customer or transaction-level identities exposed.

The SQL is review-only in docs/sql, deliberately revoked for all runtime roles; it is not a migration. The staff API is off unless MCO_ENABLE_STAFF_READ and MCO_ENABLE_LEDGER_REVIEW are both enabled and a separate authorized environment has explicitly installed the function and granted service_role execution. Invalid, failed or inconsistent data never produces an empty-looking zero report. No financial postings, live records, external calls, or configuration changes were made; actual coverage, provider reconciliation, tax accounting and staff access must be verified before activation.

## Completed-period comparisons and CSV (review only)
The private staff ledger now compares the last two complete Monday–Sunday
Central Time weeks or last two complete calendar months using one stable
statement snapshot. An up-to-31-day manual range remains available. Totals show
recorded payments less recorded refunds; they do not claim earnings, profit,
payouts, fees, sales tax or full migrated coverage. The CSV download includes
each payment-method and ledger bucket, date bounds and exact integer cents,
including pending/review counts, without customer data. The comparison RPC
has no runtime grants and requires the same authenticated owner/manager
ledger gate in an explicitly authorized test installation.
