# Rental activity review (candidate only)

Original scope requires financial and rental reporting in the management admin.
This owner/manager report is separate from the recorded cash/Stripe ledger:
choose inclusive dates in Central Time (31 maximum, through today). Counts
represent current states of native reservation allocations overlapping those
service dates. Confirmed/completed counts deduplicate reservations within a
category or resource; categories can overlap, so only the overall distinct
reservation count represents unique bookings. Cancelled and expired counts
are scheduled service overlap, not cancellation/expiry events during the range.
Stale held allocations are counted as expired, not confirmed. Maintenance,
external blocks and turnaround are excluded. Booked lodging nights are local
calendar nights clipped to the range; hourly rental duration is actual elapsed
scheduled seconds clipped to the range, not actual check-in/return durations.
These are **not occupancy percentages or verified utilization**, and completed
states are not inferred from elapsed dates.

Payment indicators count distinct confirmed/completed reservations with at least
one native succeeded/refunded payment entry and those with pending/review entries
as of snapshot, including transactions outside service dates. Refunded payment
evidence does not prove outstanding balance is paid. No booking money is allocated
across categories or guessed; the separate ledger reports payments/refunds by
recorded date. No booking rows, customer identities or payment transaction IDs
are exposed. Non-imported Peek booking-record count is all-date staging evidence,
not a count of missing reservations. An empty report means no matching native
records, not no rentals. Historical coverage, actual revenue allocation and
occupancy denominators need verified source reconciliation and owner-approved
operating/tax rules before making those claims.

SQL is stable, invoker-only, disabled by default and revoked for runtime roles.
API requires both staff read and rental review flags, authenticated owner/manager,
explicit service-role RPC grant in a separately authorized installation, and
validated bounded payload; failures do not render false zero totals. Read-only
draft, no hosted DB changes or production activation.
