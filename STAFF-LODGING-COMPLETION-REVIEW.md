# Staff lodging completion (review only)

A manager can deliberately complete an entire reconciled native lodging reservation from the
calendar only after selecting a checked-in cabin or campsite allocation whose service interval
has ended. The API and SQL do not trust the browser: the authenticated owner/manager is checked
again under lock, exact allocation/booking identity is required, and the existing booking
completion routine checks all services, the settled balance and unresolved payments. Mixed
UTV/activity groups, imported or externally owned bookings, inactive or mismatched units,
unconfirmed bookings and unknown terms are excluded. No dates, allocations, turnaround blocks,
payment or refund records change; the existing routine records a local audit and one pending
completion outbox marker. It does not send or enable customer communications.

The three separate flags (staff read, inventory reconciled and native lodging completion) must
all be enabled; the SQL must be installed separately. The staff UI confirms completion of the
entire booking, not just one selected unit. On success or uncertainty it hides both action
controls until a fresh calendar read. Neither assumed availability nor a payment receipt follows
from the UI. Do not activate until actual inventory and payment ownership have been reconciled,
staff access is approved, the database migration is reviewed and installed, and staging proves
concurrency, token/role revocation, group completion, outstanding balance, time boundaries,
and outbox delivery remains disabled unless separately authorized.
