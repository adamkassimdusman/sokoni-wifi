# Sokoni WiFi

A runnable local billing simulator for a Kenyan Wi-Fi hotspot. Next.js + TypeScript, React, PostgreSQL SQL, PGlite for zero-hosting development, and PostgreSQL via `pg` for Docker. All essential portal assets are served locally. Currency uses integer Kenyan cents; dates are stored as UTC and displayed in Africa/Nairobi.

**Status:** implemented and tested simulation foundation, not a production hotspot billing service. No physical router was accessed or changed, and no real M-Pesa payment was initiated. Read [implementation status](docs/STATUS.md) before connecting anything live.

## Start on Ubuntu

Install Node.js 22 LTS or newer and npm. Clone the public repository first:

```sh
git clone https://github.com/adamkassimdusman/sokoni-wifi.git
cd sokoni-wifi
```

Then run:

```sh
npm ci
npm run bootstrap
npm run dev -- --port 3001
```

Bootstrap prints a unique generated administrator password once. Save it securely. It will never overwrite an existing administrator. Optionally set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the shell beforehand. `.env.example` documents variables; Next.js reads `.env.local`, but bootstrap uses shell variables (or `node --env-file=.env.local --import tsx scripts/bootstrap.ts`).

- Admin: http://localhost:3001
- Customer portal / fallback URL: http://localhost:3001/portal
- Health: http://localhost:3001/api/health

Use the same hostname for all pages. If APP_ORIGIN is set, it must exactly match the address used in the browser. The current development server binds loopback; do not expose it to customers.

Local data persists in `.data/`. Only one running application process may open that embedded database. Stop the server before running bootstrap or accessing `.data/` from another process. Tests use a separate in-memory database.

The packaged `.env.example` uses port 3000 as a generic default; change APP_ORIGIN if copying it for port 3001. Port 3000 was already occupied during development. Local generated credentials are in `LOCAL_ACCESS.txt` (excluded from the source archive).

## Try the complete simulated purchase flow

1. Create an administrator and sign in.
2. Open `/portal` in another tab in the same browser. Accept terms, start the free trial. Refresh to verify the same deadline remains.
3. Select a paid package and enter a test Kenyan phone number. This creates an order; no STK Push is sent.
4. In Admin → Payments, choose **Simulate paid**. Only authenticated owners can resolve test payments.
5. The portal polls the database and shows the active entitlement, deadline and simulated receipt.
6. For outage recovery: in Network set the simulator offline, create and pay another test order, then set it online. The persistent provisioning job retries without duplicating the payment.
7. Generate a voucher batch, download the codes, and redeem a code in the portal. Codes are stored hashed and are only shown in full on creation.
8. Use Customers to extend, end, block or unblock access. Check Audit log.

The simulator uses an opaque HttpOnly cookie to identify a browser. It does **not** claim this is a trusted hotspot identity or a unique physical device. Clearing cookies or using another browser bypasses this local identity. Live deployment requires trusted router/agent-signed session identity and optionally phone verification. Do not treat the simulator as abuse-resistant public access control.

## Verification

```sh
npm run typecheck
npm test
npm run build
npm start
```

Automated tests cover trial expiry and renewal, concurrent duplicates, calendar-time authorization expiry without the worker, speed persistence, payment replay and failures, pending payments, router outage recovery, expired queue cancellation, voucher exhaustion and concurrency, device blocking, revocation and SQL rollback. They do not prove real RouterOS enforcement, actual M-Pesa settlement, captive-detection behavior or production PostgreSQL concurrency.

## Docker / PostgreSQL

Set a strong URL-safe `POSTGRES_PASSWORD` in your shell or Compose `.env` file. Set `ADMIN_PASSWORD` to at least 12 characters and `APP_ORIGIN` to your exact intended origin.

```sh
docker compose up --build -d
docker compose exec app npm run bootstrap
```

The database is private to the Compose network; HTTP is bound only to 127.0.0.1. Database initialization and package seeds are idempotent in `lib/schema.sql` and `lib/db.ts`. These are SQL migrations/seeds, not Prisma migrations. This version intentionally uses parameterized SQL and a small transaction wrapper instead of Prisma so the same schema runs in embedded PostgreSQL locally.

Do not use multiple app processes with PGlite. External PostgreSQL permits transactional row locks across processes; a production deployment should still introduce explicit versioned migrations and dedicated job workers before scaling.

## Architecture

`app/page.tsx`: authenticated admin UI. `app/portal/page.tsx`: bilingual customer portal. `app/api/[...path]/route.ts`: validated REST endpoints, same-origin write checks, cookie identity and authorization. `lib/service.ts`: transactional billing logic, durable jobs and simulated router. `lib/schema.sql`: relational constraints and indexes. `instrumentation.ts`: 15-second retry/expiration loop. `lib/auth.ts`: bcrypt passwords, hashed session tokens, owner/viewer checks and database-backed rate limiting.

Read [network deployment](docs/NETWORK.md), [payments](docs/PAYMENTS.md), [security and operations](docs/OPERATIONS.md), and [scope/status](docs/STATUS.md).
