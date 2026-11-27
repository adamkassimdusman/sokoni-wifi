# Network discovery and safe activation

## Observed environment

The workspace was empty. Node/npm/Python are available. Docker and PostgreSQL CLI were not present. The execution sandbox denied network route/neighbor inspection; `/proc/net/route` contained no usable routes. The MikroTik address, RouterOS version, wireless uplink/interface roles, DHCP, bridges, NAT, firewall, memory/storage, API availability and existing HotSpot state remain unknown. No factory defaults are assumed.

## Read-only inventory

On your Ubuntu computer use `ip route` and `ip neigh` to inspect known neighbors. Use WinBox → Neighbors to locate the router, and connect through an existing authorized management interface. Do not scan or modify unrelated equipment. Run the individual read-only commands in `scripts/router-discovery.rsc` and retain a redacted output. Wireless command availability depends on the installed package/version. Inspect System → Resources, Interfaces, Bridge, IP → Addresses/Routes/DHCP/Firewall/HotSpot/Services.

## Backup and rollback before approval

1. Keep your existing management connection and a separate Ethernet management path working. Record current IPs and port assignments.
2. In WinBox Files → Backup, create an encrypted binary backup with a unique password. Download it to encrypted storage outside the router.
3. Export a redacted text configuration using the firmware-supported export syntax. Confirm sensitive fields are hidden and download it. Record RouterOS/model compatibility.
4. Verify the backup file exists and can be retrieved. Do not perform a restore test on the operating router.
5. Prepare a command-by-command change set with inverse operations; use WinBox Safe Mode. Test management reachability after each small change.
6. If reachability fails, allow Safe Mode rollback or remove only newly created objects using the inverse change set. Binary restore is a last resort on compatible hardware/firmware and reboots/disrupts service; requires explicit approval. Never reset configuration.

## Intended topology (not configured)

Existing internet → Ethernet WAN (preferred) → MikroTik → separate customer bridge/AP → captive portal. Management uses a separate protected interface/VLAN or private VPN. Application and PostgreSQL run on Ubuntu, later a VPS. Router management never binds publicly; a private local agent or WireGuard path connects the application.

RB941 has a single radio. If uplink is wireless, inspect station mode/virtual AP compatibility for the exact RouterOS and upstream AP; do not assume simultaneous Wi-Fi WAN and hotspot is viable. Prefer Ethernet WAN.

Before approval, design customer DHCP scope, NAT egress, DNS handling, forwarding restrictions, client isolation, management firewall restrictions, and an explicit IPv6 deny or controlled IPv6 policy. Check static-IP/DNS/upstream bypass attempts in a lab. Walled-garden rules should narrowly permit the portal and only payment resources actually needed. Do not allow entire CDNs or intercept HTTPS. Daraja requests normally originate from the server; the handset handles STK authorization.

## Absolute expiry requirement

RouterOS `limit-uptime` is cumulative online time, not a calendar deadline. `session-timeout` limits an individual session. Neither alone proves calendar expiry across disconnects/reboots. A live adapter must combine trusted absolute expiry (for example RADIUS Expiration + reauthentication) with persistent router-side expiry enforcement that survives billing outages and invalidates credentials, including cached/MAC-cookie access. Test clock synchronization and reboot recovery. Reconnecting must receive only the remaining entitlement time. Never rely solely on the JavaScript countdown or a billing-server timer.

Use per-entitlement random credentials bound to trusted hotspot device/session data. Sign portal context from a private agent; never trust a query-string MAC/IP. Revoke credentials, remove active session and any remembered authorization at expiry; preserve customer Wi-Fi association and portal access. Randomized MAC addresses preclude a guarantee of physical-device uniqueness. No invasive fingerprinting.

## Sources

- https://manual.mikrotik.com/docs/authentication-authorization-accounting/hotspot-captive-portal/
- https://manual.mikrotik.com/docs/cli-reference/ip/hotspot/user/
- https://manual.mikrotik.com/docs/authentication-authorization-accounting/hotspot-captive-portal/hotspot-customisation/

Firmware-specific mutation scripts are deliberately not generated without detected configuration. This avoids suggesting destructive generic defaults.
