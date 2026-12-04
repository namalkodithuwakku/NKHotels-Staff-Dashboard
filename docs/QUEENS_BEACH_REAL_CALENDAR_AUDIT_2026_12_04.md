# Queens Beach source-of-truth audit — 2026-12-04

**WARNING: the existing Supabase `os_*` data is a partial/test dataset, NOT the complete Queens Beach Hotel calendar. No cutover permitted.**

Original Google Sheet verified read-only via connected Google Drive:
https://docs.google.com/spreadsheets/d/1tU4DmqkX9AF-MQI4ytLULE3gVepvCM_jirwOSSBdpMQ/edit

2026 calendar:
- 13 rooms across 8 room types: DDR with Balcony and Sea View (102,108,109,110,113); Triple / Sea (104,105); Twin / Sea (103); Suite / Garden (107); Suite / Sea (106); Family / Sea (112); DBL Sea View (111); DBL Pool View (101).
- 365 dated rows and 969 nonempty room-date cells across the 13 room columns. These are **calendar cell values, not yet parsed/validated as independent bookings**, and cannot be compared directly to booking counts.
- 2027 has the same 13-column inventory; 243 nonempty room-date cells through its current dated content at inspection.
- 2023–2025 use different header/date row layouts; migration parser must detect year-specific layout rather than assume a uniform grid.

Current Supabase source `os_*` has 10 rooms and only 7 booking allocations, dated July 14–August 7 2026. The prior claim that its DBL/TPL room types represent the complete hotel inventory was **incorrect**. `nkh_*` currently contains the 10-room, 7-allocation dormant copy, which **must be replaced safely after a complete source review**. Do not turn the existing property active, and do not enable database-first read or writes yet.

A separate private Supabase review table `nkh_migration.sheet_room_inventory_review` stores the **13 room/type labels only**, obtained read-only from Google Sheets. It does not alter live tables, sheets, scripts, or reservations.

Next:
1. Read-only parse all relevant Sheet year tabs, understanding booking grouping, merged cells, occupancy markers, cancellations, room closures, and original Apps Script rules; use a comprehensive export only when confirmed complete.
2. Reconcile the full physical inventory; use room numbers 101–113 as stable identifiers with correct room-type names and counts.
3. Safely reconcile historical and future reservations and details before any `nkh_*` replacement; retain old snapshots and source row lineage.
4. Only after QA, transactional cutover and explicit approval; do not write to Google Sheets or Apps Script.

No Google Sheets or Apps Script files have been modified.
