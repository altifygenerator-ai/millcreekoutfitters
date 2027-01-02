# Native booking value and source comparison — candidate only

The original build calls for individual site performance, comparisons across
periods, and weekly/monthly money reports. Use selected inclusive Central Time
dates (up to 31) for a creation-date cohort; the existing ledger is instead
cash/Stripe payment and refund records by transaction date, and the rental
activity report uses service-date overlap. Do not combine these periods or
sum the category and resource rows.

Booking origin counts native records of all states by source, with Other /
unspecified explicitly retained. Recorded pretax booked amounts show full
confirmed/completed booking totals only when **every** booking in the period
has exact supported original native evidence: non-imported native request
with matching staff/customer/source, matching allocation IDs/times and counts,
actual date/cents quote lines matching duration and line total, and allocated
subtotal matching booking subtotal. Inactive or changed allocations, imported
bookings, incomplete snapshots, newer unverified pricing structures and
empty periods suppress the entire amount breakdown. No partial amount estimate
shown. Booked charge values are assigned by native resource and its category,
not by guessed labels. Whole-booking tax stays separate, unallocated; unknown
tax suppresses tax total. Discount/fee/tax-type separation needs approved
immutable evidence from future supported pricing, not inferred zero values.
Cash received on combined reservations cannot be allocated to individual
resources without verified payment application evidence. These amounts are
not cash, occupancy, earned revenue, settlement or profit. Historical Peek
coverage still needs reconciliation before operational or accounting use.

This is a disabled-by-default GET-only staff review, gated by owner/manager
identity and MCO_ENABLE_STAFF_READ plus MCO_ENABLE_BOOKING_VALUE_REVIEW.
Candidate SQL has no production migration or runtime role grants. Future
authorization, coverage, source and tax validation remain necessary.
