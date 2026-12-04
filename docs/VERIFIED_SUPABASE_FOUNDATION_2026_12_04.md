# Supabase database-first verification — 2026-12-04

**Production project:** `qzdhgmstpozoclrnkmuh`. The actual hotel inventory source is `public.os_property_room_types`, **not** `public.os_room_types`. The prior foundation note describing room IDs as orphaned was incorrect.

## Live source correction and audited import

- Queens Beach Hotel `NKH001` has two valid `os_property_room_types` rows: `DBL` Deluxe Double Room (6 rooms), and `TPL` Deluxe Triple Room (4 rooms). All 10 `os_rooms.room_type_id` values resolve and all 7 `os_calendar_bookings.room_type_id` values resolve.
- Transactional migration `map_queens_beach_valid_room_types_20261204` created matching `nkh_room_types` records and assigned names and type UUIDs to all 10 imported `nkh_calendar_rooms` records.
- Original `os_room_types` Standard Room exists, with zero associated rooms. The copied standard type is retained inactive and was not deleted.
- Cross-check after migration: 0 unresolved room types; 7/7 original bookings match their `nkh_calendar_bookings` copies on ID, group, stay dates, room, guest, payment fields. 10/10 room IDs match.
- Queens Beach remains `Inactive`, calendar mode `google_sheet`, and `calendar_sheet_code IS NULL`. Therefore it is **not** exposed in active property calendars and neither portal was switched.
- Legacy Sheets, Apps Script, and `os_*` tables were untouched.

## Database functions installed and tested

Applied additive service-only functions from:
- `20261203092000_native_booking_group_rpc.sql`
- `20261203093000_native_calendar_operations_rpc.sql`
- `20261203103000_staff_remaining_operations.sql`

Tested rejection of write operations for dormant hotel and verified that `anon` and `authenticated` do not have direct EXECUTE grants for the native booking functions. Temporary write tests for booking creation, room status, cancellation and deletion were run in nested rollback-only database transactions. Verified no retained test bookings/events; baseline remains 7 bookings and 0 events.

**Not tested:** simultaneous real client requests, application route compatibility, Supabase REST exposure on active credentials, Owner identity provisioning, complete historical Google Sheet inventory, production cutover. No flags have been switched.

## Security review

Supabase advisor reported RLS-enabled/no-policy info findings on the six new server-only tables; this is intentional because browser-role direct grants are revoked and all application access is via service-role server APIs. Advisor also reported existing unrelated `SECURITY DEFINER` RPC warnings on `public.os_*` and other functions. Do not change these without reviewing existing application dependencies.

## Next safe actions

1. Validate all source bookings against all year tabs of the untouched original Sheets through **read-only** export if approved; no write to Sheets.
2. Review Owner Portal login/session verification vs database grants and decide reliable low-latency authorization.
3. Complete / test DB-mode RPC routes and read responses with API integration checks.
4. Configure a preview-only cutover after all reservations and room types reconcile.
5. Explicit approval before enabling Google Sheets background writer or production source change.
