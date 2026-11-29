# RouterOS 6 production agent. Use a NEW private ROUTER_LIVE_TOKEN; never commit it.
# This script is a staged hardware candidate, not yet validated on the router.
{
  :local token "REPLACE_WITH_NEW_LIVE_TOKEN";
  :if (([:len $token] != 64) || ($token ~ "[^0-9a-f]")) do={ :error "Invalid live token"; }
  :global sokoniLiveBoot;
  :if ($sokoniLiveBoot != "ready") do={
    /ip hotspot active remove [find where user~"^sw-live-[a-f0-9]+$"];
    /ip hotspot user remove [find where name~"^sw-live-[a-f0-9]+$" and comment="Sokoni managed live"];
    /ip hotspot user profile remove [find where name~"^sw-live-[a-f0-9]+$"];
    :set sokoniLiveBoot "ready";
  }
  # Remove our unused credentials even when the cloud is offline.
  :foreach u in=[/ip hotspot user find where name~"^sw-live-[a-f0-9]+$" and comment="Sokoni managed live"] do={
    :local n [/ip hotspot user get $u name];
    :if ([:len [/ip hotspot active find where user=$n]]=0) do={
      /ip hotspot user remove $u;
      /ip hotspot user profile remove [find where name=$n];
    }
  }
  :local ids "";
  :foreach a in=[/ip hotspot active find where server="cw-hotspot" and user~"^sw-live-[a-f0-9]+$"] do={
    :local n [/ip hotspot active get $a user];
    :if ([:len $n]=24) do={
      :if ([:len $ids]>0) do={:set ids ($ids . ",");}
      :set ids ($ids . [:pick $n 8 24]);
    }
  }
  :local total [/ip hotspot active print count-only where server="cw-hotspot"];
  :local trials [/ip hotspot active print count-only where server="cw-hotspot" and user~"^T-"];
  :local started [/system resource get uptime];
  :local result [/tool fetch url="https://sokoni-wifi.vercel.app/api/router/live" http-method=post http-data=("POLL|" . $total . "|" . $trials . "|" . $ids) http-header-field=("Authorization: Bearer " . $token) check-certificate=yes output=user as-value];
  :local payload ($result->"data");
  :if ($payload="NO_JOB") do={ :return; }
  :if ([:pick $payload 0 7]="REVOKE|") do={
    :local id [:pick $payload 7 [:len $payload]];
    :if (([:len $id]!=16)||($id~"[^a-f0-9]")) do={:error "Invalid revoke";}
    :local n ("sw-live-" . $id);
    /ip hotspot active remove [find where user=$n];
    /ip hotspot user remove [find where name=$n and comment="Sokoni managed live"];
    /ip hotspot user profile remove [find where name=$n];
    :return;
  }
  :local fields [:toarray ""];
  :local start 0;
  :for i from=0 to=5 do={
    :local sep [:find $payload "|" $start];
    :if ([:typeof $sep]="nil") do={:error "Malformed grant";}
    :set fields ($fields, [:pick $payload $start $sep]);
    :set start ($sep+1);
  }
  :set fields ($fields, [:pick $payload $start [:len $payload]]);
  :local id ($fields->1);
  :local mac ($fields->2);
  :local pass ($fields->3);
  :local seconds ($fields->4);
  :local up ($fields->5);
  :local down ($fields->6);
  :if (($fields->0)!="GRANT" || ([:len $id]!=16) || ($id~"[^a-f0-9]") || ([:len $pass]!=48) || ($pass~"[^a-f0-9]")) do={:error "Invalid grant fields";}
  :if (!($mac~"^[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]$")) do={:error "Invalid device";}
  :if (!($seconds~"^[0-9]+$") || !($up~"^[0-9]+$") || !($down~"^[0-9]+$")) do={:error "Invalid duration or speed";}
  :if (([:tonum $seconds]<1)||([:tonum $seconds]>2678400)||([:tonum $up]<1)||([:tonum $up]>1000)||([:tonum $down]<1)||([:tonum $down]>1000)) do={:error "Invalid limits";}
  :local hosts [/ip hotspot host find where server="cw-hotspot" and mac-address=$mac];
  :if ([:len $hosts]!=1) do={:return;}
  :local ip [:tostr [/ip hotspot host get ($hosts->0) address]];
  :if (!($ip~"^10[.]20[.]30[.][0-9]+$") || ($ip="10.20.30.1")) do={:return;}
  :if ([:len [/ip hotspot active find where server="cw-hotspot" and mac-address=$mac]]>0) do={:return;}
  :local n ("sw-live-" . $id);
  :if ([:len [/ip hotspot user find where name=$n]]>0) do={:return;}
  :local duration ([:totime ($seconds . "s")] - ([/system resource get uptime]-$started));
  :if ($duration<1s) do={:return;}
  :do {
    /ip hotspot user profile add name=$n shared-users=1 add-mac-cookie=no session-timeout=$duration rate-limit=($up . "M/" . $down . "M");
    /ip hotspot user add name=$n password=$pass profile=$n server=cw-hotspot mac-address=$mac limit-uptime=$duration comment="Sokoni managed live";
    /ip hotspot active login ip=[:toip $ip] user=$n password=$pass;
    :if ([:len [/ip hotspot active find where user=$n and mac-address=$mac]]!=1) do={:error "Activation not confirmed";}
  } on-error={
    /ip hotspot active remove [find where user=$n];
    /ip hotspot user remove [find where name=$n and comment="Sokoni managed live"];
    /ip hotspot user profile remove [find where name=$n];
    :log warning "Sokoni live grant failed";
  }
}
