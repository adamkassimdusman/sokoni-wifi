CREATE TABLE IF NOT EXISTS settings (id int PRIMARY KEY DEFAULT 1 CHECK(id=1), brand text NOT NULL DEFAULT 'Sokoni WiFi', welcome text NOT NULL DEFAULT 'A little connection. A world of possibilities.', support text NOT NULL DEFAULT '', trial_minutes int NOT NULL DEFAULT 15 CHECK(trial_minutes>0), renewal_hours int NOT NULL DEFAULT 24 CHECK(renewal_hours>0), router_online boolean NOT NULL DEFAULT true);
INSERT INTO settings(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS admins(id text PRIMARY KEY,email text UNIQUE NOT NULL,password_hash text NOT NULL,role text NOT NULL DEFAULT 'owner' CHECK(role IN ('owner','viewer')));
CREATE TABLE IF NOT EXISTS auth_sessions(token_hash text PRIMARY KEY,admin_id text REFERENCES admins(id),expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS devices(id text PRIMARY KEY,blocked boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS packages(id text PRIMARY KEY,name text NOT NULL,minutes int NOT NULL CHECK(minutes>0),price_minor int NOT NULL CHECK(price_minor>=0),download int NOT NULL CHECK(download>0),upload int NOT NULL DEFAULT 1 CHECK(upload>0),active boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS entitlements(id text PRIMARY KEY,device_id text NOT NULL REFERENCES devices(id),package_id text NOT NULL REFERENCES packages(id),kind text NOT NULL,starts_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,status text NOT NULL CHECK(status IN ('pending','active','expired','revoked')),download int NOT NULL,upload int NOT NULL);
CREATE INDEX IF NOT EXISTS entitlement_device ON entitlements(device_id,expires_at);
CREATE TABLE IF NOT EXISTS trials(device_id text PRIMARY KEY REFERENCES devices(id),last_started timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS orders(id text PRIMARY KEY,device_id text NOT NULL REFERENCES devices(id),package_id text NOT NULL REFERENCES packages(id),amount_minor int NOT NULL,phone text NOT NULL,status text NOT NULL DEFAULT 'pending',checkout_id text UNIQUE NOT NULL,receipt text UNIQUE,entitlement_id text UNIQUE REFERENCES entitlements(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS payment_events(id text PRIMARY KEY,order_id text REFERENCES orders(id),result text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS jobs(id text PRIMARY KEY,entitlement_id text UNIQUE REFERENCES entitlements(id),status text NOT NULL DEFAULT 'pending',attempts int NOT NULL DEFAULT 0,last_error text,updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS router_authorizations(entitlement_id text PRIMARY KEY REFERENCES entitlements(id),device_id text NOT NULL,expires_at timestamptz NOT NULL,download int NOT NULL,upload int NOT NULL,disabled boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS vouchers(code_hash text PRIMARY KEY,label text NOT NULL,package_id text REFERENCES packages(id),max_uses int NOT NULL CHECK(max_uses>0),uses int NOT NULL DEFAULT 0,expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS redemptions(code_hash text REFERENCES vouchers(code_hash),device_id text REFERENCES devices(id),entitlement_id text REFERENCES entitlements(id),created_at timestamptz DEFAULT now(),PRIMARY KEY(code_hash,device_id));
CREATE TABLE IF NOT EXISTS audit(id text PRIMARY KEY,actor text NOT NULL,action text NOT NULL,details jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS rate_limits(key text PRIMARY KEY,hits int NOT NULL,reset_at timestamptz NOT NULL);

CREATE TABLE IF NOT EXISTS owner_bootstrap_state(id int PRIMARY KEY CHECK(id=1), configured_hash text NOT NULL);

-- Isolated owner-requested zero-charge hardware test, not a billing entitlement.
CREATE TABLE IF NOT EXISTS router_test_job(id int PRIMARY KEY CHECK(id=1), job_id text UNIQUE NOT NULL, ip text NOT NULL, mac text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), claim_until timestamptz NOT NULL, cooldown_until timestamptz NOT NULL, claimed_at timestamptz);

CREATE TABLE IF NOT EXISTS payhero_owner_test(id int PRIMARY KEY CHECK(id=1), external_reference text UNIQUE NOT NULL, phone text NOT NULL, amount_minor int NOT NULL CHECK(amount_minor=100), status text NOT NULL CHECK(status IN ('initiating','pending','unknown','provider_confirmed','failed')), provider_reference text UNIQUE, checkout_id text UNIQUE, receipt text UNIQUE, created_at timestamptz NOT NULL DEFAULT now(), last_checked timestamptz);

CREATE TABLE IF NOT EXISTS payhero_owner_test_archive(slot int PRIMARY KEY CHECK(slot=1), external_reference text UNIQUE NOT NULL, phone text NOT NULL, amount_minor int NOT NULL, original_status text NOT NULL, created_at timestamptz NOT NULL, archived_at timestamptz NOT NULL DEFAULT now(), reconciled_by text NOT NULL, reconciliation_note text NOT NULL);

CREATE TABLE IF NOT EXISTS live_access(id text PRIMARY KEY, mac text NOT NULL, package_id text NOT NULL REFERENCES packages(id), package_name text NOT NULL, amount_minor int NOT NULL CHECK(amount_minor>=0), receipt text UNIQUE, source text NOT NULL CHECK(source IN ('manual_verified','hardware_test')), minutes int NOT NULL CHECK(minutes>0), download int NOT NULL, upload int NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, revoked_at timestamptz, last_seen timestamptz, last_offer timestamptz, actor text NOT NULL);
CREATE INDEX IF NOT EXISTS live_access_deadline ON live_access(expires_at);
CREATE TABLE IF NOT EXISTS live_router_state(id int PRIMARY KEY CHECK(id=1), seen_at timestamptz NOT NULL, active_count int NOT NULL, managed_count int NOT NULL, trial_count int NOT NULL);

ALTER TABLE live_access DROP CONSTRAINT IF EXISTS live_access_source_check;
ALTER TABLE live_access ADD CONSTRAINT live_access_source_check CHECK(source IN ('manual_verified','hardware_test','payhero_verified'));
CREATE TABLE IF NOT EXISTS payhero_live_pilot(id text PRIMARY KEY, slot int UNIQUE NOT NULL CHECK(slot=1), mac text NOT NULL, phone text NOT NULL, package_id text NOT NULL REFERENCES packages(id), package_name text NOT NULL, amount_minor int NOT NULL CHECK(amount_minor>0), minutes int NOT NULL CHECK(minutes>0), download int NOT NULL, upload int NOT NULL, callback_hash text NOT NULL, status text NOT NULL CHECK(status IN ('initiating','pending','unknown','failed','paid','review')), provider_reference text UNIQUE, checkout_id text UNIQUE, callback_checkout text, callback_receipt text, diagnostic text, receipt text UNIQUE, grant_id text UNIQUE REFERENCES live_access(id), created_at timestamptz NOT NULL DEFAULT now(), last_checked timestamptz);

ALTER TABLE live_access ADD COLUMN IF NOT EXISTS first_seen timestamptz;

CREATE TABLE IF NOT EXISTS live_router_pairing(id int PRIMARY KEY CHECK(id=1), token_hash text NOT NULL, paired_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS payhero_post_kyc_test(slot int PRIMARY KEY CHECK(slot=1), id text UNIQUE NOT NULL, phone text NOT NULL, amount_minor int NOT NULL CHECK(amount_minor=1000), callback_hash text NOT NULL, status text NOT NULL CHECK(status IN ('initiating','pending','unknown','review','failed','verified')), provider_reference text UNIQUE, checkout_id text UNIQUE, callback_checkout text, callback_receipt text, receipt text UNIQUE, diagnostic text, created_at timestamptz NOT NULL DEFAULT now(), last_checked timestamptz);

ALTER TABLE payhero_post_kyc_test DROP CONSTRAINT IF EXISTS payhero_post_kyc_test_slot_check;
ALTER TABLE payhero_post_kyc_test ADD CONSTRAINT payhero_post_kyc_test_slot_check CHECK(slot>=1);

CREATE TABLE IF NOT EXISTS payhero_checkout(id text PRIMARY KEY, mac text NOT NULL, phone text NOT NULL, package_id text NOT NULL REFERENCES packages(id), package_name text NOT NULL, amount_minor int NOT NULL CHECK(amount_minor>0), minutes int NOT NULL CHECK(minutes BETWEEN 1 AND 44640), download int NOT NULL CHECK(download BETWEEN 1 AND 1000), upload int NOT NULL CHECK(upload BETWEEN 1 AND 1000), callback_hash text NOT NULL, status text NOT NULL CHECK(status IN ('initiating','pending','unknown','failed','review','verified','paid')), provider_reference text UNIQUE, checkout_id text UNIQUE, callback_checkout text, callback_receipt text, receipt text UNIQUE, grant_id text UNIQUE REFERENCES live_access(id), diagnostic text, created_at timestamptz NOT NULL DEFAULT now(), last_checked timestamptz, verified_at timestamptz);
CREATE INDEX IF NOT EXISTS payhero_checkout_status ON payhero_checkout(status,created_at);
