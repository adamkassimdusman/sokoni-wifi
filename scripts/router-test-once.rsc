# RouterOS 6 one-shot hardware test. Not an unattended paid-access agent.
# Replace REPLACE_WITH_ROUTER_TOKEN privately before pasting the entire block.
# Keep management access open and do not interrupt the script during its two-minute run.
{
  :local token "REPLACE_WITH_ROUTER_TOKEN";
  :if (([:len $token] != 64) || ($token ~ "[^0-9a-f]")) do={ :error "Invalid token format"; }
  :local fetched [/tool fetch url="https://sokoni-wifi.vercel.app/api/router/test-job" http-method=post http-data="" http-header-field=("Authorization: Bearer " . $token) check-certificate=yes output=user as-value];
  :local payload ($fetched->"data");
  :if ($payload = "NO_JOB") do={ :put "NO_JOB"; :error "Queue a fresh test first"; }
  :local fields [:toarray ""];
  :local start 0;
  :for i from=0 to=5 do={
    :local sep [:find $payload "|" $start];
    :if ([:typeof $sep] = "nil") do={ :error "Malformed test response"; }
    :set fields ($fields, [:pick $payload $start $sep]);
    :set start ($sep + 1);
  }
  :set fields ($fields, [:pick $payload $start [:len $payload]]);
  :local jobId ($fields->1);
  :local clientIp ($fields->2);
  :local clientMac ($fields->3);
  :local account ($fields->4);
  :local pass ($fields->5);
  :if (($fields->0) != "TEST" || ($fields->6) != "120") do={ :error "Unexpected job"; }
  :if (([:len $jobId] != 16) || ($jobId ~ "[^a-f0-9]") || ($account != ("cw-test-" . $jobId))) do={ :error "Invalid job identifier"; }
  :if (([:len $pass] != 48) || ($pass ~ "[^a-f0-9]")) do={ :error "Invalid test password"; }
  :if (!($clientIp ~ "^10[.]20[.]30[.][0-9]+$") || ($clientIp = "10.20.30.1")) do={ :error "Invalid hotspot IP"; }
  :if (([:len $clientMac] != 17) || !($clientMac ~ "^[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]$")) do={ :error "Invalid MAC"; }
  :local ipValue [:toip $clientIp];
  :if ([:typeof $ipValue] != "ip") do={ :error "Invalid IP"; }
  :if ([:len [/ip hotspot host find where server="cw-hotspot" and address=$ipValue and mac-address=$clientMac]] != 1) do={ :error "Phone is not currently present at this IP and MAC"; }
  :if ([:len [/ip hotspot active find where address=$ipValue]] != 0) do={ :error "Phone already has an active session"; }
  :if ([:len [/ip hotspot user find where name=$account]] != 0) do={ :error "Test account already exists"; }
  :do {
    /ip hotspot user add name=$account password=$pass profile=cw-paid server=cw-hotspot mac-address=$clientMac limit-uptime=2m comment="Sokoni cloud hardware test";
    /ip hotspot active login ip=$ipValue user=$account password=$pass;
    :if ([:len [/ip hotspot active find where user=$account and address=$ipValue]] != 1) do={ :error "Activation not confirmed"; }
    :put "TEST_ACTIVE";
    :delay 2m;
    /ip hotspot active remove [find where user=$account];
    /ip hotspot user remove [find where name=$account];
    :put "TEST_FINISHED";
  } on-error={
    /ip hotspot active remove [find where user=$account];
    /ip hotspot user remove [find where name=$account];
    :error "TEST_FAILED";
  }
}
