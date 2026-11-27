# Implementation status — honest boundaries

## Implemented

- Responsive Next.js admin UI and English/Kiswahili portal, local fonts/assets, countdown using a server-time offset, warning at five/one minutes, terms/privacy draft, voucher form, transaction recovery within the same browser, optional configured WhatsApp link.
- Database-backed revenue chart, date range, customer search/pagination, CSV exports, package editing/availability, branding text/trial settings, payment statuses, vouchers, audit log, router simulator status and jobs.
- Transactional trial renewal, device blocking, paid/voucher entitlements, persisted deadlines/speeds, retryable provisioning, idempotent payment resolution, hashed vouchers, concurrent redemption protection.
- bcrypt administrator login, HttpOnly SameSite cookies, origin checks, database-backed rate limiting, parameterized queries, owner/viewer write protection. No default public password.
- PostgreSQL schema, embedded local runtime, Docker/PostgreSQL configuration, startup seed, installation/operations documentation and simulation tests.

## Not implemented or not verified

- **Physical MikroTik adapter and secure hotspot login.** There is no real RouterOS API driver in this version. Hardware state, firmware, network topology and API permissions are unknown. Simulated authorization is a database predicate, not actual packet filtering. Router-side reboot recovery, accounting, data counters and firewall isolation have not been tested.
- **Daraja sandbox/production adapter.** No OAuth, STK request, callback or provider-query endpoint is enabled. Only owner-authenticated test payment resolution is supported. Browser success cannot authorize access. Real payment integration needs official contract review and credentials; callback authenticity must not be assumed.
- Actual captive portal auto-detection on Android/iOS/Windows/macOS, firmware-specific setup scripts, RADIUS absolute expiration, signed device context, anti-randomized-MAC abuse protections and phone verification.
- Data-quota packages, cumulative-online-time packages, multiple simultaneous devices, scheduled/promotional pricing, phone lookup recovery across browsers, logo uploads, QR vouchers, voucher sales revenue, complimentary grants, package upgrades and per-session speed edits.
- Complete relational models/UI for locations, routers, customer accounts, permissions, sessions/accounting history, promotions and notifications. Current schema is a core subset, not the entire requested future schema.
- Additional growth/traffic/conversion charts, historical bandwidth statistics, arbitrary date filters, sorting/pagination on every table. Dashboard lists currently cap at 500 records; do not use this as production accounting.
- 2FA, password reset, administrator management UI, automatic retention/deletion, full security audit, automated scheduled backups, legal review, production observability and production SLA.
- Loyalty, referrals, reseller accounts, forecasts, suspicious-activity detection, scheduled reports, feedback and other secondary modules.

No claim of Kenyan regulatory compliance is made. Privacy and terms text are testing drafts requiring operator identity, contact, retention, lawful-basis and local legal review.

## Next safe milestone

Obtain a read-only router inventory from the current network, choose a private management path, review backup/rollback, then implement and test the firmware-compatible adapter in isolation. Separately complete Daraja sandbox verification and reconciliation before enabling real payments. Public operation remains disabled by the absence of live adapters.
