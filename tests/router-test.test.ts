import { test } from "node:test";
import assert from "node:assert/strict";
import { routerAuthorized, validTestDevice, testPayload } from "../lib/router-test";
test("hardware test accepts only the configured agent token", () => {
  assert.equal(routerAuthorized(null, "a".repeat(64)), false);
  assert.equal(routerAuthorized("Bearer " + "a".repeat(64), undefined), false);
  assert.equal(routerAuthorized("Bearer " + "b".repeat(64), "a".repeat(64)), false);
  assert.equal(routerAuthorized("Bearer " + "a".repeat(64), "a".repeat(64)), true);
});
test("hardware test cannot target other networks or multicast MACs", () => {
  assert.equal(validTestDevice("10.20.30.200", "02:00:00:00:00:01"), true);
  for (const ip of ["10.20.30.1", "192.168.88.1", "10.20.30.255", "10.20.30.020", "10.20.30.2|evil"])
    assert.equal(validTestDevice(ip, "02:00:00:00:00:01"), false);
  assert.equal(validTestDevice("10.20.30.2", "FF:FF:FF:FF:FF:FF"), false);
  assert.equal(validTestDevice("10.20.30.2", "00:00:00:00:00:00"), false);
});
test("test commands are fixed-format, single-device and exactly 120 seconds", () => {
  const value = testPayload({ job_id: "a".repeat(16), ip: "10.20.30.200", mac: "02:00:00:00:00:01" });
  const fields = value.split("|");
  assert.equal(fields.length, 7);
  assert.equal(fields[0], "TEST");
  assert.equal(fields[4], "cw-test-" + "a".repeat(16));
  assert.match(fields[5], /^[a-f0-9]{48}$/);
  assert.equal(fields[6], "120");
  assert.throws(() => testPayload({ job_id: "a|b", ip: "10.20.30.200", mac: "02:00:00:00:00:01" }));
});
