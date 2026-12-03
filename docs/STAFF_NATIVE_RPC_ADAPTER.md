# Staff native RPC adapter

Opt-in NKH_NATIVE_BOOKING_RPC=true routes create, edit, cancel and move to staged SQL RPCs. Leave disabled until migrations and tests pass. Existing permanent delete and room status routes are not converted. Existing session checks are retained, not a new authorization model. The expected snapshot guards changes after server snapshot retrieval, not edits since the user's screen loaded. Test concurrent operations, exact response compatibility, authorization, and database error mapping before activation. No live configuration changes.
