import { test } from "node:test";
import assert from "node:assert/strict";
import { GET } from "../app/api/router/heartbeat/route";

test("router heartbeat fails closed and authenticates only the configured token", async () => {
  const old = process.env.ROUTER_AGENT_TOKEN;
  const call = (authorization?: string) => GET(new Request("https://example.com/api/router/heartbeat", { headers: authorization ? { authorization } : {} }));
  try {
    delete process.env.ROUTER_AGENT_TOKEN;
    assert.equal(call().status, 503);
    process.env.ROUTER_AGENT_TOKEN = "a".repeat(64);
    assert.equal(call().status, 401);
    assert.equal(call("Bearer " + "b".repeat(64)).status, 401);
    const res = call("Bearer " + "a".repeat(64));
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "SOKONI_ROUTER_OK");
    assert.equal(res.headers.get("cache-control"), "no-store");
  } finally {
    if (old === undefined) delete process.env.ROUTER_AGENT_TOKEN;
    else process.env.ROUTER_AGENT_TOKEN = old;
  }
});
