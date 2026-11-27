# Verification record — 27 November 2026

## Passed

- TypeScript checking (`npm run typecheck`).
- Automated billing suite: **14 passed, 0 failed**. Real SQL operations in an isolated embedded PostgreSQL database, simulated router and payment provider only.
- HTTP smoke flow: access without an administrator rejected, customer attempts to resolve payment rejected, cross-origin writes rejected, GET logout rejected, valid administrator login, trial activation, duplicate-trial rejection, stable deadline after reconnect, order creation, owner-only simulated payment success, duplicate success idempotency, portal receipt/session recovery, logout revocation.
- Final production build passed after all code changes and formatting.
- Production server restart test passed: paid order and original trial deadline persisted, and both admin and portal routes returned HTTP 200. Test server was stopped after verification.
- Customer portal rendered and visually inspected using the in-app browser. Subsequent admin navigation timed out in the browser automation, so a complete visual/browser interaction audit is not claimed. Admin endpoints were verified via HTTP.
- Installed dependency audit reported zero known vulnerabilities at installation time. This is not a security audit.

## Test artifacts

`tests/billing.test.ts` contains isolated billing cases. `scripts/http-smoke.mjs` is an opt-in local integration script; it reads the generated `LOCAL_ACCESS.txt`, creates explicitly simulated records and requires a running local server. Never run it against a real billing service. Test receipts use the `SIM` prefix. The local database contains test activity; no fictional traffic counters were added.

## Not tested

Physical RB941 / RouterOS, actual network enforcement, real traffic limits, native captive portal detection, Daraja sandbox or production, external PostgreSQL/Docker runtime, VPS/TLS deployment, browser/device matrix, load testing or Kenyan legal compliance.

Network discovery in this execution environment was blocked; no live router IP/firmware facts were established. No router mutations or real payments occurred.
