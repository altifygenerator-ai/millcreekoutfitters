# Mill Creek isolated Stripe sandbox rehearsal
Status: **local preflight only, not a live integration.** The verified Stripe
connector account is Millcreekoutfitters, test mode only. Do not use
Horsehead, another merchant, a live key, customer details, or Peek data.

## What is ready
- A local operator command constructs a fresh, private disposable PGlite
  database. It applies the existing native migrations and exact quote
  bindings to fictional lodging inventory, retains a durable attempt and
  receipt ledger, and proves the real native 15-minute hold rejects Hosted
  Checkout. A deliberately longer synthetic hold enables one $30.10 test
  deposit; operational hold policy is not changed.
- A loopback-only HTTP receiver, `http://127.0.0.1:4242/stripe-review/webhook`,
  accepts raw signed requests up to 256 KiB. It ACKs only after a durable
  receipt is confirmed. It will never publish a booking or post a payment.
- There is no Vercel webhook route, production environment change, real
  inventory, charge, guest communication or registered endpoint from this
  work. The preview return page is non-authoritative.

## One operator setup session, once the user is available
1. Verify the Stripe CLI binary and official install instructions
   (<https://docs.stripe.com/stripe-cli>) and use the authorized
   Mill Creek **sandbox** (not live mode). Authenticate CLI to that test
   account independently of the restricted application key. Verify account and
   mode before starting forwarding; do not use persistent live credentials.
2. Create a new restricted **test** key in that sandbox, with only Checkout
   Sessions write/read, account read, Payment Intents read and Charges read;
   confirm the exact Dashboard permission labels and required dependencies,
   then validate via a read-only account check. No customer, refund, payout,
   product administration, live access or tax registration grant. Store the
   key in a private temporary operator environment, never commit or chat it.
3. Start Stripe CLI in the verified sandbox and listen for only
   `checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired`:
   `stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired --forward-to http://127.0.0.1:4242/stripe-review/webhook`.
   Review CLI docs/help for the exact sandbox account selection. Keep the CLI's
   separate signing secret private. This is an ephemeral CLI listener, NOT a
   dashboard webhook destination or production registration.
4. Verify an approved Mill Creek preview origin whose
   `/stripe-sandbox-result.html` renders the non-authoritative page. Set the
   private process configuration: `VERCEL_ENV=development`,
   `MCO_STRIPE_SANDBOX_REVIEW=true`, `MCO_STRIPE_MODE=sandbox`,
   `MCO_STRIPE_SANDBOX_ACCOUNT` equal to the verified account,
   `MCO_STRIPE_SANDBOX_KEY` restricted test key,
   `MCO_STRIPE_SANDBOX_WEBHOOK_SECRET` from the active CLI listener, and
   `MCO_STRIPE_SANDBOX_RETURN_ORIGIN` equal to the approved origin.
   Do not set these on any hosted environment or paste credentials in chat.
5. From repository root run
   `node scripts/stripe-local-sandbox-review.mjs --run-fictional-sandbox`.
   This starts one receiver and one exact expected Checkout Session; the
   operator sees the resulting Stripe-hosted test URL. Complete using Stripe
   sandbox test payment details only. Never use an actual guest/card.
6. Verify provider account and test mode, expected cents/currency,
   client reference and metadata, actual completed session, intent and charge,
   signed event delivery, exactly one receipt and candidate, no native payment
   or outbox write, booking held. Test a same-event delivery if capable (a
   different `stripe trigger` event is NOT the same checkout). If any step is
   unknown or fails, preserve local attempt/receipt state and reconcile
   before creating another. The local receiver returns 503 for unproven
   receipts, and never substitutes success-page fulfillment.
7. Stop CLI and script, safely clear temporary key material, preserve redacted
   evidence. No real reservation/payment was created; this remains a
   synthetic booking proof, not live-system acceptance.

## Remaining
Live payment credentials after separate authorization, exact host deployment
and runtime DB transaction design, registered signed HTTPS destination,
approved real checkout/hold duration policy, reservation capture/refund
and late payment handling, settlement reconciliation, live booking/import
cutover and POS card acceptance are still outstanding.
