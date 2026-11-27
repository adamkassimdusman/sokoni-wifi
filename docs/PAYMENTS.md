# Payment integration boundary

The installed provider is simulation-only. The portal creates a pending order with server-priced amount in cents and a normalized Kenyan phone number. An authenticated owner selects a test outcome. SQL transactions and a row lock prevent replay from granting multiple entitlements. Receipts are explicitly prefixed SIM. A browser cannot set payment status. There is no public callback route accepting an unverified success message.

## Daraja sandbox milestone

Create a Safaricom developer account/application and select sandbox M-Pesa Express. Obtain sandbox consumer key/secret, shortcode and passkey from the official portal. Keep all secrets server-side. Configure an HTTPS callback URL. Do not paste production secrets into source, frontend bundles or logs.

Official API references (dynamic pages could not be fetched in this build environment):

- https://developer.safaricom.co.ke/APIs/MpesaExpressSimulate
- https://developer.safaricom.co.ke/APIs/MpesaExpressQuery

Before implementing, confirm current OAuth, STK initiation, query and callback contracts in that portal. Persist the provider's MerchantRequestID and CheckoutRequestID with the immutable order amount before allowing activation. Validate callback schema and reconcile matching request identifiers, phone, amount and unique receipt. Treat callbacks as hints until independently verified with provider query/authoritative settlement evidence. A queried success code alone may not carry every amount/receipt field; do not invent them. Keep uncertain transactions pending for reconciliation/manual evidence review rather than grant access blindly.

Use a persistent payment reconciliation job for missing callbacks and timeouts, bounded retries/backoff, OAuth token caching with expiry skew, and redacted structured logging. Reconcile money independently of router provisioning; retry a paid order's provisioning without sending another STK Push. Resolve cancelled/failed/unknown outcomes distinctly. A late provider success needs reconciliation rather than an irreversible local timeout failure.

Test in sandbox: success, user cancellation, timeout, incorrect amount, wrong checkout ID, forged callback, duplicate receipt, callback before initiation response, duplicate callbacks, missing callback, retry after process restart and router offline after payment. No production charge is authorized by this implementation. Request explicit user approval before initiating any real payment.
