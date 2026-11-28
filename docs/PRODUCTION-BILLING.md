# Production billing rollout
The production dashboard excludes simulated access and payments. Native trial settings remain untouched. Hosted legacy simulated purchase, redemption, session management and voucher generation routes are disabled. Historical simulator records are retained but excluded from production reporting.

## Credentials and router
An old router token was found embedded in a public script. The current source now contains placeholders only. Revoke the old token, review access to historical deployments, and never reuse it. Generate a NEW 64-character lowercase hex token privately and set ROUTER_LIVE_TOKEN (production, sensitive). It must differ from ROUTER_AGENT_TOKEN. Redeploy. Disable the old sokoni-test-poll scheduler before enabling the new agent.

Open scripts/router-live-agent.rsc and review it. Replace only REPLACE_WITH_NEW_LIVE_TOKEN in a private local copy. Save in RouterOS System Scripts as sokoni-live-agent. Scheduler interval 30s, prevent overlapping script jobs. Do not expose the MikroTik management interface. The new agent only modifies dedicated sw-live-* accounts and profiles; native trial and unrelated users are untouched.

Use /billing (owner-only) to verify actual router reports and queue a KSh 0 two-minute hardware grant. Verify real traffic, expiry, a disconnect/reconnect and restart during a session. The fixed deadline is stored on the server; a newly issued router session is capped at the remaining time, accounting for fetch duration. Startup cleanup removes managed credentials before reauthorizing. Physical validation is mandatory; the script has not been run on hardware yet.

## Payments
Do not collect public online payments until PayHero STK initiation, authenticated settlement reconciliation, and verified customer-to-device binding are proven. Two earlier owner payment attempts are unresolved; do not reset or retry them. /payhero-test retains read-only reconciliation diagnostics. A manual payment path exists for an owner to record an independently verified receipt against an exact package and confirmed device. It is disabled unless LIVE_MANUAL_BILLING_ENABLED=1, which must only be enabled after successful physical validation. This path does not initiate STK or automatically verify receipts. Do not charge if the live router is not reporting. No production payment or live agent token is committed.

## Rollback
Disable the new scheduler, then remove only managed sw-live-* accounts/profiles if needed. Never reset the router or delete historical database records. A code rollback could restore simulated reporting; prefer fixing forward with the old payment endpoints disabled.
