# Shared calendar transaction and projection foundation

This migration creates a disabled-by-default per-property projection configuration and a durable dirty-revision queue. Booking and room changes enqueue within the same transaction only for explicitly enabled native properties. No worker exists yet. A worker must serialize per-property projections, use a consistent snapshot, acknowledge only the revision actually projected, retry failures, and reconcile before enabling.

The native booking overlap guard is defined but deliberately not installed. Before activation, audit duplicate room names and overlapping non-cancelled allocations. Test concurrent writes under the actual database isolation level; use an exclusion constraint or a single transaction RPC with property locking for the final guarantee. The existing Staff API still performs multi-step edits, so this guard alone does not make edits atomic.

No production activation, data import, session changes, or UI changes are included. Do not enable projection configuration or change property modes yet.
