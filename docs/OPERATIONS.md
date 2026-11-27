# Security, deployment and operations

This is a development foundation, not a production-certified deployment.

## Current controls

Bcrypt hashes passwords at cost 12. Session tokens and voucher codes are SHA-256 hashed at rest. Session tokens are random 256-bit values and expire after eight hours. Customer identity uses a random HttpOnly browser cookie. All write routes require POST and a matching Origin; SameSite cookies provide another boundary. Admin writes require owner role. Viewer role can be created administratively in SQL, but there is no user-management screen. SQL values are parameterized and request fields validated with Zod. CSV exports prefix formula-like cells. React escapes text. Secrets are not exposed in client code.

Set APP_ORIGIN to your exact HTTPS origin for Secure cookies. Restrict server access behind a reverse proxy before using it outside localhost. Configure body limits, TLS, timeouts and rate limiting at the proxy. The app's global login throttling is intentionally simple and can be exhausted; use a trusted proxy-derived client identity before production. The CSP currently permits inline scripts/styles for Next.js; replace script unsafe-inline with per-request nonces before public deployment. No two-factor authentication or password reset is implemented.

## Reliability

Jobs, payment events, authorization deadlines and entitlements persist in SQL. The instrumentation worker retries pending jobs and expires entitlements every 15 seconds; requests also reconcile state. Simulated router authorization checks its stored expiry independently of worker scheduling. This demonstrates the intended state machine, not real packet enforcement. Failed jobs retain attempts/error; retry backoff and dead-letter escalation remain production work. Live router acknowledgment must be recorded before reporting connected.

## Database backup

For local embedded testing: stop the server, copy `.data/` to secure offline storage, then restart. Never open or copy a live embedded database as a consistency guarantee. For PostgreSQL:

```sh
mkdir -p backups
docker compose exec -T database pg_dump -U sokoni -d sokoni -Fc > backups/sokoni.dump
```

Encrypt backups, restrict permissions, rotate them according to the operator's retention policy and regularly restore to an isolated database to verify. Schedule daily backups using a locally reviewed cron/systemd task; this build does not install such a task. Do not overwrite production for a restore drill.

## VPS migration

Keep the database private. Place the application behind a TLS reverse proxy, set APP_ORIGIN, use a secrets manager/environment variables, restore a tested PostgreSQL backup, and connect to the router through a private VPN or local agent. Do not expose RouterOS API ports, PostgreSQL, WinBox or SSH broadly. Do not publish the simulator as a payment-capable service. Before live operation complete the missing adapters, trusted identity, monitoring, accounting, security tests and legal review.

## Troubleshooting

- Sign-in fails: run bootstrap once; it prints the generated local password. Existing accounts are never silently reset.
- Origin rejected: use a consistent hostname and match APP_ORIGIN (localhost and 127.0.0.1 differ).
- Database lock/init failure: stop competing PGlite processes. Use PostgreSQL for multiple processes.
- Paid but pending: check Network simulator status and pending jobs. Toggle online, then Refresh.
- Trial not renewed: reconnecting does not reset the stored renewal deadline. Clearing browser storage is not a supported production identity mechanism.
- Portal unavailable after physical expiration: this has not been tested on hardware; verify narrow walled-garden/DNS and captive detection configuration in the lab.
- No dashboard traffic: there is no live accounting adapter. No synthetic bandwidth is displayed.

## Privacy readiness

Define a controller/operator contact and data retention before launch. Implement authenticated subject access/correction/deletion requests and minimization, assess registration/other obligations with qualified Kenyan advice, and document payment retention separately from device/session logs. Draft portal notices are not a compliance determination. Do not collect traffic contents or browsing history.
