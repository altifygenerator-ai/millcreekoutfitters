# Staff lodging check-in (review only)

The calendar now has a narrow native lodging check-in path: click an in-window confirmed cabin
or campsite allocation, deliberately confirm its arrival, and refresh the calendar after the
database acknowledges it. A failure or uncertain response never constitutes a successful check-in.
This is deliberately narrower than cancellation, payment, check-out, ATV handoff, or imported
reservation management. It records no payment and changes no dates or allocation blocking.

The endpoint requires the existing staff authentication, the configured staff origin, exact booking
and allocation IDs, and all three flags (staff read, reconciled inventory, native lodging arrival).
The server derives the actor from the authenticated active owner/manager; browser input cannot
choose an actor. The review-only SQL candidate repeats the staff role check inside a transaction,
locks the booking and allocation, excludes external and non-native bookings and non-lodging units,
and invokes the existing arrival guard. Direct browser roles cannot execute the wrapper.
An exact retry uses the existing arrival timestamp and creates no duplicate audit event.

The SQL is intentionally in docs/sql, not a production migration. The branch does not apply it,
enable the flags, seed staff, reconcile inventory, or alter any provider. Before activation, obtain
approval of actual inventory, named native bookings and staff permissions, review and install the
migration, and run authenticated staging acceptance including logout, permission revocation,
real Postgres concurrency, time-window and timeout recovery. No production readiness is implied.
