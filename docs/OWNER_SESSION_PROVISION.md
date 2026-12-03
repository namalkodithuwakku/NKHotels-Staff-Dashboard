# Owner session provisioning

Opt-in NKH_OWNER_SESSION_PROVISION_ENABLED=true after migration. Live legacy verification precedes provisioning. Existing approved local account and explicit property grant required; no automatic account or grant creation. Hash only, 15-minute rolling expiry, never resurrect revoked tokens or reassign tokens. Legacy verification remains mandatory every request, so latency target is not yet met. No live accounts provisioned. Test revocation, username mapping, roles, cross-property denial and expiry before activation.
