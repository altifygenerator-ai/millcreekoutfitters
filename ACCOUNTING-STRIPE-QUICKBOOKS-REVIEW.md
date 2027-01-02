# Mill Creek — line-level accounting and Stripe/QuickBooks handoff

Review-only extension of the existing quote and payment work. Silas's feedback
on December 30 emphasized separate cabin, RV, UTV, tour and retail items and
distinct sales/lodging taxes. No QuickBooks account, tax setup, Stripe catalog,
payment or accounting record has been changed. No real rate is invented.

## Accounting source of truth
- Persist the immutable approved quote and exact product/rate/quantity and
  explicit add-on/discount breakdown. Revenue categories: cabins, RV sites,
  UTV rentals, guided tours, retail and separately reviewed add-ons. Do not
  infer categories or mix unrelated products from their name. Keep actual
  specific option names, reference IDs, stable approved QuickBooks items and
  Stripe product/rate IDs.
- Preserve sales and lodging tax separately as liabilities; rate IDs and
  accounting tax mapping must be approved. Never model tax as a normal
  revenue product or assume the same rates apply to every product.
- A full first booking payment has a draft Stripe line-item projection from
  the actual immutable exact quote, with named product data, explicit
  provider tax-rate IDs, expected total and tax by kind. Verify actual
  Stripe account, active exclusive rates, currency, jurisdiction, and returned
  amount_total/total_details tax before connecting this to the sandbox adapter.
  Dynamic adjusted quotes, tours/shared packages, retail POS and discounts
  require their own approved immutable line evidence; this module does not
  pretend they are integrated. The invoice preview deliberately is not a
  callable endpoint.
- Deposit/balance review preserves the complete invoice and outstanding amount.
  Do not mark a security deposit as revenue or automatically recognize
  prepaid bookings. The accountant/owner must agree deposit recognition,
  tax timing and allocations. Do not send the generic deposit as a fully
  categorized earned sale. Retain explicit refund allocations against the
  original captured invoice and prior refunds; not current rates or guessed
  percentages. A separate provider-verified gross/fee/net/payout reconciliation
  must tie to Stripe balance transactions and bank deposits.
- Stripe Connector by QuickBooks can import sales, refunds, payouts and fees.
  Use it as the chosen bank/payment ingestion path if the exact Mill Creek
  account supports it; prevent duplicate native QBO postings. Product/SKU
  mapping, tax codes/accounts, deposit liability, fees/refunds/disputes and
  payout clearing must actually be verified, not assumed to map from labels.
  Free connector per Intuit's app listing; QuickBooks subscription cost or
  Simple Start feature entitlements not selected here. Do not use Horsehead's
  merchant or accounting realm.

Official references:
https://quickbooks.intuit.com/app/apps/appdetails/stripeconnector/
https://quickbooks.intuit.com/learn-support/en-us/help-article/manage-integrations/connect-manage-stripe-transactions-quickbooks/L10TzOVcN_US_en_US

## Review and acceptance
`lib/accounting-review.mjs` revalidates the prior exact quote, fingerprints
the owner/accountant-reviewed mapping tied to the quote plan version,
reconciles every integer-cent line and actual tax component, and prepares
a constrained full-payment line projection. Explicit partial payment and
refund allocation review preserve invoice/line references without a real
provider or ledger write. Verify captured funds and all prior refunds from
authoritative payment records first; fixture numbers are synthetic.
`test/exact-option-quote-review.test.mjs` exercises mixed cabin + UTV
taxes, mapping drift, deposit/balance and refund protections.

Next: connect exact isolated Mill Creek Stripe sandbox and approved
QuickBooks company, collect source tax/rate policy and accountant's agreed
deposit handling, implement durable attempt/receipt/booking/payment snapshot
store, prove real sandbox checkout and signed webhooks match named line items
and tax totals. Compare connector import before permitting any direct posting.
No live checkout, accounting activation or replacement of Peek.
