# Cutover protection

Set NKH_DATABASE_FIRST_MIGRATION_LOCK=true before migration to disable the destructive legacy mode endpoint. The optional database protection table blocks mode changes for enrolled properties; it does not protect booking rows against legacy deletes before a mode update. Freeze legacy writers and drain in-flight requests before cutover. Require atomic inbound sync, backups and reconciliation. No properties enrolled and no flags changed by this commit.
