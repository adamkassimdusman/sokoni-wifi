# Live payments and owner security — 28 November 2026

## Deployment scope
Existing project: https://sokoni-wifi.vercel.app
Admin sign-in: https://sokoni-wifi.vercel.app/
Customer portal: https://sokoni-wifi.vercel.app/portal
Preserved package prices and existing native trial link to http://10.20.30.1/login?var=connect.
The native trial and physical router behavior have not been retested in this update.

## Owner password (keep it out of chat)
Owner email: adamkassimdusman@gmail.com.
Run `python3 scripts/owner-password.py` from this project in your own terminal.
It prompts twice without echoing, hashes with bcrypt cost 12, and writes only the hash and email to `.env.owner-hash` (mode 0600, ignored by Git).
In the existing Vercel project's Production environment, set ADMIN_BOOTSTRAP_EMAIL to that email and replace ADMIN_BOOTSTRAP_HASH with the hash value, then redeploy.
A changed bootstrap hash is applied once and invalidates existing owner sessions; an unchanged hash does not overwrite a password changed through Settings on subsequent deployments.
The old initial owner is renamed once, retaining its ID and history. Other accounts cannot sign in or use existing sessions because every authorization checks the configured owner email and owner role. No administrator registration endpoint exists.
You can also use Settings → Administrator password with your current private password. This invalidates all sessions and requires signing in again. Passwords must be at least 12 characters and no more than 72 UTF-8 bytes.

## Lipa Haraka — blocked before charging
Official source checked: https://lipaharakaapis.co.ke/developers
The documented STK endpoint is POST https://lipaharakaapis.co.ke/api.php?action=api_stk, form-urlencoded, using api_key, channel_id, phone and integer KES amount. The adapter validates amounts and treats a returned checkout reference only as pending, never paid. It never retries initiation automatically.
Production variables already present (values never read or logged): LIPA_HARAKA_API_KEY, LIPA_HARAKA_CHANNEL_ID, LIPA_HARAKA_WEBHOOK_SECRET.
The till 9309020 is not substituted for CHANNEL_ID; the provider's channel ID selects the merchant payment route.

Callback URL: https://sokoni-wifi.vercel.app/api/payments/lipaharaka/callback
The endpoint intentionally returns 503 and grants nothing. Do not treat the dashboard Test Webhook as a successful integration yet.
The public docs describe JSON payment.updated events but do not specify a verifiable C2B signature header, signing algorithm, canonical signed bytes or an authenticated transaction-status lookup. A webhook secret alone does not establish any of those. No guessed HMAC scheme, source IP or User-Agent is trusted.
Ask provider support for the exact C2B signature header, algorithm, encoding, raw-body canonicalization, timestamp/replay rules, retry schedule and authenticated payment lookup contract. Do not send your secret. Automatic approval and public STK initiation remain disabled until that is verified.
The callback parser and reference/amount/phone/receipt matching are tested building blocks only, not a live settlement lifecycle. No new payment records or entitlements are created by this disabled callback. Forged, duplicate and unsigned callbacks receive the same refusal.

## Data and rollback
Only an additive owner_bootstrap_state table is added; existing transactions, devices, prices and history are preserved. Schema initialization remains transactional with a PostgreSQL advisory lock. Owner rename and explicit hash updates revoke sessions.
Before this release, production was deployment dpl_7EahgKnbNCxu8Fk3rhjQQbhC8kHT, commit 692e0fe18a096038f4d1154426c10fbf2ee7743b. Keep it as a rollback reference. Rolling application code back also rolls back these security restrictions; do not reset the database. A password change is not undone by a deployment rollback.

## Physical router and remaining work
The encrypted pre-hotspot backup is now saved in the user's Downloads. The latest repository contains native trial integration. An outbound paid-access agent, trusted customer-session binding, absolute paid expiry, real session statistics, reconnect and offline recovery remain to be implemented and physically tested. The existing admin router adapter is still a simulator. Never expose MikroTik management to the public internet.
Router browser inspection was blocked by automatic approval review's usage-limit failure, not a determination that the action was unsafe. No router mutation was attempted in this update.
No MikroTik mutation commands are provided until the current live configuration can be inspected again; prior inventory is stale after the newer trial deployment.

## First KSh 1 test — not authorized or run
Only after authenticated callbacks, verified customer binding and the router agent pass tests: obtain explicit approval for one KSh 1 charge to the owner's chosen phone. Use a separate owner-only test order with the amount fixed server-side at 100 minor units; do not change existing package prices. Initiate once, enter PIN only on the handset, match provider reference/amount/payer, confirm a single entitlement, check router activation and expiry, replay the verified event to confirm no extra time, and retain the receipt. Do not retry an ambiguous initiation without reconciliation. This test flow is not implemented or enabled yet.
