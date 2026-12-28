# Peek migration preflight (offline review only)

This candidate complements the existing owner/manager-only staff migration review. The pure module is separate from the transport: the existing authenticated read-only review endpoint also presents its aggregate findings. It is not a public endpoint, SQL migration or operational writer. No production data or business-sensitive figures belong in the repository.

`makePeekMigrationPreflight(input, now)` in `lib/peek-migration-preflight.js` accepts the existing staged Peek record envelopes for four source classes:

- `resourceRows`: map-unit records from `map-units.csv`.
- `bookingRows`: only the `order_reconciliation_snapshot` records from `future-orders.csv`; do not mix historical or raw order-detail snapshots.
- `historicalRows`: only the `historical_booking_export` records from `customer-orders.csv`; these are historical context, not current booking or payment truth.
- `rateRows`: option/duration records from `live-price-matrix.csv`.

The caller supplies those records securely; the pure module never reads a database, file, network, or provider. The preflight result exposes no raw guest data, booking/order identifiers, waiver references, or private source values. The existing authorized reviewer can still see the captured detail rows as before. In the staff API, the historical reference comparison requests only the booking ID and status/payment labels for the bounded set of captured reconciliation references, using a JSON path projection and exact-count validation. The lookup is a subset, not a complete historical export; failed or partial lookups are displayed as unavailable rather than absence. No historical raw payload, guest details, or new identifiers are returned to the browser. The existing staff gate and no-store/authenticated manager/owner checks remain unchanged. No provider activation or database write is added.

For source freshness, supply independent extraction metadata for each of `resources`, `bookings`, `history`, and `rates` in `sourceManifest`:
```js
{
  resources: { complete: true, expectedRows: 20,
    snapshotDate: '2031-01-03', capturedAt: '2031-01-03T18:00:00Z' },
  bookings: { complete: true, expectedRows: 1,
    snapshotDate: '2031-01-03', capturedAt: '2031-01-03T18:00:00Z' },
  history: { complete: true, expectedRows: 1,
    snapshotDate: '2031-01-03', capturedAt: '2031-01-03T18:00:00Z' },
  rates: { complete: true, expectedRows: 1,
    snapshotDate: '2031-01-03', capturedAt: '2031-01-03T18:00:00Z' }
}
```
Those values are synthetic examples only. Independently establish the actual provider snapshot date in Arkansas time and the complete expected row count before forwarding metadata. Ingest timestamps in `mc_import_records.received_at` are not provider capture times. Source capture must be no more than six hours old, not future-dated, in an exact UTC timestamp, and match the batch snapshot date. Mixed, incomplete, mismatched or unconfirmed snapshots cannot claim current availability. Even all four current reports do not establish an atomic source snapshot or migration authorization. The staff API supplies no guessed source manifest, so this review remains stale or capture-unverified until independent current provider exports are actually established.

## What can be deterministically prepared

Exact map IDs and categories can produce twenty **incomplete, inactive** identity candidates only when the full map agrees with the public catalog. In particular `rv-1` through `rv-5` are water/electric, `rv-6` through `rv-14` full hookup, `cabin-a/b` bunk, `cabin-c/d` rustic, `cabin-e/f` deluxe. E/F queen subtype remains unknown. These objects intentionally are not database insert payloads and omit required amounts/operational rules. Do not substitute zero prices to satisfy non-null database columns.

Captured booking products and recognized pooled resource lines can produce only provisional peak demand, using half-open local wall-clock intervals and quantities. Unknown multi-item/package lines, malformed ranges, duplicate booking references or mixed batches suppress demand. Cancelled, pending, blank or unmatched historical status is not permission to remove a captured future interval. Pooled counts cannot identify a promised numbered site or a particular vehicle; turnout/turnaround, DST, current provider status, source completeness and exact capacity still require reconciliation. Combined deluxe demand is shown separately from each subtype; unknown fleet/subtype capacities remain unknown.

The review can compare historical references within memory, classify missing/ambiguous status and payment labels and count conflicting historical labels relative to observed order balances. Duplicate order identifiers may represent legitimate multi-item orders; the planner refuses a total balance sum rather than double-counting. A captured zero balance is not payment evidence, and open-balance snapshots are not transactions. The normalized system must preserve Peek ownership and associated cash obligations. No customer identity merge, ledger receipt/refund, waiver or insurance status is produced.

Option/duration price rows are validated and counted, not collapsed into invented nightly rates. Deposit values left unknown by source remain unknown. No plan becomes approved/active.

## Safe next steps

1. Obtain complete current read-only Peek source exports, explicit cancellation and current balance status, and stable mapping/assignment evidence. Reverify E/F subtype, fleet/guide identities, overlap/turnaround and all existing booked intervals.
2. Model dated pricing windows, option/duration/add-on terms, deposits, taxes, specific-site fees, shared vehicle/guide constraints and any closure or maintenance dates. Get approved business terms for anything the provider source cannot establish.
3. Design a transactional importer in an isolated database using stable provider/external identity, an explicit operator review batch and idempotent retry tests. Stage inactive incomplete identifiers instead of guessing required values. Keep raw/private exports separate, and never turn pooled bookings into guessed site assignments.
4. Protect all existing Peek reservations as separately owned blocks, and keep their payment collection and settlement in Peek unless an explicit reconciled transfer has been approved; never submit imported bookings to vQuip as new bookings. The new system must fail closed when source reconciliation is incomplete.
5. Only after all acceptance checks and explicit cutover approval should a versioned, audited production import and enablement be considered.

The offline helper always returns migration, public availability and payment creation disallowed, even when source checks look complete. Its synthetic tests run in the existing `npm test` workflow. No real customer data or credentials are in its tests.
