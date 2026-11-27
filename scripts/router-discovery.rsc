# READ ONLY. Run individual commands after signing in through WinBox terminal.
# Firmware command availability varies; report errors, do not reset the router.
/system resource print
/system routerboard print
/system package print
/interface print detail
/interface wireless print detail
/ip address print detail
/ip route print detail
/interface bridge print detail
/interface bridge port print detail
/ip dhcp-client print detail
/ip dhcp-server print detail
/ip dhcp-server network print detail
/ip firewall filter print detail
/ip firewall nat print detail
/ip hotspot print detail
/ip hotspot profile print detail
/ip hotspot user profile print detail
/ip service print detail
/file print
# Do not publish exports containing secrets, public IPs or customer identifiers.
