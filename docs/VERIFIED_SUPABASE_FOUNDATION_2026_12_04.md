# Verified Supabase foundation — 4 December 2026

Supabase project: `qzdhgmstpozoclrnkmuh` (N K Hotel OS Project).

Applied directly to Supabase, with successful post-migration counts:

- Private migration snapshot: `nkh_migration.source_snapshots`, 1 property, 10 rooms, 7 bookings, 1 legacy type.
- Private preview: `nkh_migration.*_preview`.
- Six new `public.nkh_*` core tables for properties, room types, rooms, bookings, sync state and events; all with RLS and no `anon` or `authenticated` direct table privileges.
- Dormant copy: Queens Beach Hotel (NKH001), 10 rooms, 7 bookings. `nkh_properties.client_status='Inactive'`, `calendar_source_mode='google_sheet'`, and `calendar_sheet_code IS NULL`. Neither portal has been switched.
- Existing `public.os_*` data remains untouched.
- Legacy Apps Script and original Google Sheets are untouched.

## Important unresolved source inconsistency

The `os_rooms` table references two missing `os_room_types` IDs (4 + 6 rooms). Its single surviving type ("Standard Room") is associated with zero rooms. All ten copied `nkh_calendar_rooms.room_type_id` fields are therefore NULL. Seven rooms have no reliable type label; no type was invented. Existing booking labels were copied where available. The full original records, including orphan IDs, remain in `os_*` and the private snapshots.

Do NOT mark the property Active, enable `supabase` calendar mode, or set a sheet ID until room types and a complete Google Sheets reservation export have been reconciled. Live sheet contents have not been read or reconciled. A missing reservation in the existing `os_calendar_bookings` cannot be assumed absent from Google Sheets.

## Mode-switch guard

The legacy `/api/calendar/mode` route formerly deleted and regenerated rooms/bookings before changing modes. It now requires explicit `NKH_ENABLE_LEGACY_CALENDAR_MODE_SWITCH=true` in addition to any prior guard. **Do not enable this flag for database-first migration.** Use the separately reviewed atomic cutover after verification.

## Remaining

Confirm complete source calendar inventory and room-type mapping; compare row-level fields including currency, occupancy and payment; install and test transactional RPCs; audit Owner login/auth integration; complete asynchronous Sheets projection but do not write to Sheets until explicitly approved; test preview and then cut over.
