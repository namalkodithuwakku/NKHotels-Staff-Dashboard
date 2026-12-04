# Queens Beach calendar candidate reconstruction — 4 December 2026

## Sources and access
Source Google Sheet (read-only):
https://docs.google.com/spreadsheets/d/1tU4DmqkX9AF-MQI4ytLULE3gVepvCM_jirwOSSBdpMQ/edit

No changes to Google Sheets, Apps Script, live `os_*` records, or inactive `nkh_*` copies. All inspection and candidate data stored in **private** `nkh_migration.sheet_booking_segments_review` (RLS/public access restrictions maintained by schema grants).

## Identification method
- Read room columns and day rows **by year-specific header format**.
- Treat a nonempty room/date cell as an **occupied room-night**, not one booking.
- Segment consecutive days on the **same room + exact guest/display label + cell background RGB**. This is a candidate room allocation, not proof of a distinct booking; a repeated same guest/color could hide different stays and an allocation may span rooms.
- Extract `NKHOTELS_BOOKING_V1` cell-note metadata (Booking ID, Check In, Check Out, Booking Ref) when present; explicit booking identifiers take precedence over heuristic merging. Mark segments as structured only if dates match segment boundaries and note IDs are consistent.
- Retain original year, room number, column letter, first/last row, label, colour, dates and any structured Booking ID in private staging. No phone/email details or complete note bodies were copied to this staging table.
- Use cross-year continuity review to flag same-room, same-display-label, same-background bookings that touch Jan 1. These are review candidates, not automatic factual merges. `nkh_migration.sheet_booking_continuity_review` is an access-restricted view.

## Candidate counts (not reservation counts)

| Year | Occupied room-date cells | Provisional room segments |
| --- | ---: | ---: |
| 2023 | 37 | 19 |
| 2024 | 1,187 | 158 |
| 2025 | 1,171 | 172 |
| 2026 | 969 | 183 |
| 2027 | 243 | 29 |
| **Total** | **3,607** | **561** |

2026: 17 cells contain the structured `NKHOTELS_BOOKING_V1` marker, representing 6 distinct Booking IDs linked to 6 candidate room segments. The remaining 177 2026 segments lack an extracted structured identifier.

Cross-year candidate continuations: 2024→2025 = 6, 2025→2026 = 10, 2026→2027 = 4. The 2023 grid starts in February and has a different room arrangement, including legacy labels such as `108 Tub`; those older rooms must not be assumed 1:1 equivalent to current inventory without review.

## Limitations / pre-cutover blockers
- The actual production `parseCalendarSheet_` code was not available in GitHub. The portal's `mergeDisplayBookings` is a **display** merge based on same guest/room/source/status and touching dates; it is not proof of booking identity.
- Formatting alone can represent status/channel distinctions; a background colour change is a conservative split, not definitive separate booking.
- Structured notes may encode multi-room reservations. Group using Booking ID/reference and parsed `Rooms:` metadata when a complete export is available.
- Manual entries, cancellation, room blocks, and two adjacent same-labelled bookings can remain ambiguous.
- Year tabs may be incomplete, especially 2023/2027.
- The 561 staged segments **must not be inserted into live `nkh_calendar_bookings` as 561 confirmed reservations**.
- No cutover until complete inventory and parsed reservations reconcile, including payment details and booking IDs, with full rollback plan. Maintain old portal workflow. Google Sheets writes expressly prohibited at this stage.

## Verified safety
Private audit totals verified in SQL: 561 segments = 3,607 occupied cells; 20 cross-year continuity candidates; `anon` has no access to the private schema; existing dormant `nkh_calendar_bookings` remains at 7, original `os_calendar_bookings` remains at 7, Queens Beach `nkh_properties` remains Inactive.
