# Review mirror worker

Opt-in Apps Script function writes revision-specific room and booking tabs only. Requires explicit property-to-spreadsheet mapping and worker credentials. Uses script lock, ownership notes, formula-safe text and readback checks. It deliberately does not acknowledge projection or modify the legacy calendar. Use a restricted test spreadsheet because guest details are personal data. Revision tabs accumulate; retention and legacy-layout writer remain outstanding. Not deployed or tested.
