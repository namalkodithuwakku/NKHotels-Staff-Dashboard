# Database-first release gate

## Projection
The disabled worker endpoint exposes a snapshot and revision acknowledgement. It is not a Sheets writer. A trusted worker must acquire a per-property external lock, fetch the latest snapshot, validate destination and layout, preserve non-calendar cells, write and verify all affected years, then acknowledge only the successfully applied revision. Never acknowledge partial writes. Do not run multiple writers for a property. Existing direct Staff writers must be migrated or locked before relying on snapshot consistency.

## Identity
Keep existing login UI. A trusted legacy session bridge must verify the session against Apps Script and current account/property grants, provision hashed expiring sessions, and propagate logout/revocation. Do not import plaintext passwords. The bridge requires the actual deployed Apps Script project and deployment access.

## Migration
Back up Sheets and database. Export all years and full booking notes, preserve stable group and allocation IDs, verify counts, dates, financial totals, room statuses and overlaps. Reject incomplete exports. Freeze legacy writers and inbound sync during final import; do not use the existing destructive mode switch. Reconcile before enabling database transport.

## Release gates
Compile both applications; apply migrations to disposable Supabase; test role isolation, cancelled bookings, multi-room gaps, cross-year stays, stale edits, concurrent writes, retries and projection failures. Test existing UI response shapes. Measure latency. Activate one property only after all checks pass. No live activation is authorized by this code.
