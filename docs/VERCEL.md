# Vercel deployment prerequisites

The public repository can deploy the web application, but it remains a simulator.

1. Connect a persistent PostgreSQL database and set DATABASE_URL as a server-side secret. Never use embedded PGlite, /tmp storage or an in-memory database for hosted billing. The application rejects a missing database on Vercel.
2. Set APP_ORIGIN to the exact public HTTPS origin. This enables same-origin writes and Secure session cookies.
3. Initialize a dedicated database and administrator using the existing bootstrap command from a trusted environment with the database credentials supplied privately. Do not upload the local administrator credential file or test database.
4. Verify /api/health reports database=connected, administrator login works, and trial/payment/voucher state survives independent requests. A successful build alone is insufficient.
5. Vercel does not run the application's local 15-second interval. Current simulation reconciliation occurs on API requests. Live billing requires durable scheduled/background processing plus router-enforced deadlines; do not claim access termination is implemented by a hosted timer.
6. Implement an authenticated private local router agent or VPN architecture. Vercel cannot reach the router's private LAN address directly. Never port-forward RouterOS management to the internet.
7. Only after a downloaded backup, reviewed rollback and explicit approval: configure the MikroTik customer HotSpot and narrowly permit the hosted portal. Configure trusted router/session identity and secure reauthentication. Uploading the app does not configure a captive portal.

Live MikroTik and Daraja integrations are not yet implemented. Customer entry points must remain clearly labelled simulation until hardware and provider tests pass.

References: https://vercel.com/docs/storage and https://vercel.com/docs/functions/limitations
