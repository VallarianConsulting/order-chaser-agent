// The real path: an MCP client over HTTP. Same rule as everywhere — no sign-in, no answer — and the tool list is the
// SDK's, so this is what a real client sees. Needs `npm ci`; skips with the reason when the SDK is absent.
import { test } from "node:test";
import assert from "node:assert/strict";

import { sdkAvailable, SKIP } from "./needs-sdk.ts";

const HAVE = await sdkAvailable();
const sdk = HAVE ? { client: await import("@modelcontextprotocol/sdk/client/index.js"), http: await import("@modelcontextprotocol/sdk/client/streamableHttp.js") } : null;
const serve = HAVE ? await import("../../src/serve.ts") : null;

const lines = [{ id: "L-2", brand: "northline-ceramics", customer: "cedar-row-studio", orderedAt: "2026-11-20", promisedShipDate: "2026-11-29", shipDate: null, reason: null, needsPerson: false }];

test("over HTTP: no token is refused, the right token is answered", { skip: HAVE ? false : SKIP }, async () => {
  const server = await serve!.startServer({ token: "oc_test_token", getLines: () => lines, recorded: true, port: 0 });
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/mcp`;

  const unsigned = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  assert.equal(unsigned.status, 401);
  assert.match((await unsigned.json()).error, /sign in/i);

  const wrong = await fetch(url, { method: "POST", headers: { authorization: "Bearer other", "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }) });
  assert.equal(wrong.status, 401);

  const client = new sdk!.client.Client({ name: "test-client", version: "1.0.0" });
  await client.connect(new sdk!.http.StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { authorization: "Bearer oc_test_token" } } }));
  const tools = await client.listTools();
  assert.deepEqual(tools.tools.map((t: { name: string }) => t.name), ["which_orders_are_late"]);
  assert.equal(tools.tools[0].annotations?.readOnlyHint, true, "it is read-only in what a client is told, not only in what the code does");

  const call = await client.callTool({ name: "which_orders_are_late", arguments: { customer: "cedar-row-studio", asOf: "2026-12-04" } });
  const answer = JSON.parse((call.content as { text: string }[])[0].text);
  assert.deepEqual(answer.orders.map((o: { lineId: string }) => o.lineId), ["L-2"]);

  await client.close();
  server.close();
});

test("a server with no token configured does not start", { skip: HAVE ? false : SKIP }, async () => {
  await assert.rejects(() => serve!.startServer({ token: "", getLines: () => [], recorded: false, port: 0 }), /ORDER_CHASER_TOKEN is required/i);
});
