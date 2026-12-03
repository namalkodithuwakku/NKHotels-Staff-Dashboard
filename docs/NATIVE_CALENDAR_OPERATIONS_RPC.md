# Native calendar operations (staged)

Service-only RPC for group cancellation, single allocation movement and room status. Property locking coordinates with the staged group replacement RPC. Existing routes still bypass these locks. Caller must authenticate and authorize property/role, resolve booking IDs and validate expected versions before invoking. Test stale requests, concurrent moves, same-group collisions, duplicate rooms and rollback. Queue triggers capture committed changes only for enabled properties. No activation or route integration in this migration.
