// The remote MCP server: read-only, with sign-in. These are the tests that need `npm ci` — the core of the repo
// runs with no install. When the SDK is absent they skip with the reason, so `npm test` does not fail on a machine
// that has not installed anything.
import { test } from "node:test";
import assert from "node:assert/strict";

import { sdkAvailable, SKIP } from "./needs-sdk.ts";

const HAVE = await sdkAvailable();
const mcp = HAVE ? await import("../../src/mcp-server.ts") : null;

const TOKEN = "oc_test_token";
const req = (headers: Record<string, string> = {}) => new Request("http://127.0.0.1:8000/mcp", { headers });

test("a missing token is refused, and a wrong one is refused", { skip: HAVE ? false : SKIP }, async () => {
  assert.equal(mcp!.authorize(req(), TOKEN), null, "no header, no caller");
  assert.equal(mcp!.authorize(req({ authorization: "Bearer wrong" }), TOKEN), null);
  assert.equal(mcp!.authorize(req({ authorization: `Bearer ${TOKEN}` }), TOKEN), TOKEN);

  const missing = await mcp!.handleHttpRequest(req(), { token: TOKEN, getLines: () => [] });
  assert.equal(missing.status, 401);
  const body = await missing.json();
  assert.match(body.error, /sign in/i, "it says what is needed, not just 'no'");

  const wrong = await mcp!.handleHttpRequest(req({ authorization: "Bearer nope" }), { token: TOKEN, getLines: () => [] });
  assert.equal(wrong.status, 401);
});

test("the server exposes one tool and it is read-only", { skip: HAVE ? false : SKIP }, () => {
  const names = mcp!.toolNames();
  assert.deepEqual(names, ["which_orders_are_late"]);
  assert.ok(names.every((n) => !/^(set|write|send|update|delete|create)_/.test(n)), "nothing here can change anything");
});

test("asked by brand, and asked by customer, it answers from what is known", { skip: HAVE ? false : SKIP }, async () => {
  const lines = [
    { id: "L-1", brand: "northline-ceramics", customer: "cedar-row-studio", orderedAt: "2026-11-20", promisedShipDate: "2026-11-27", shipDate: "2026-12-08", reason: "press was down", needsPerson: false },
    { id: "L-2", brand: "northline-ceramics", customer: "cedar-row-studio", orderedAt: "2026-11-20", promisedShipDate: "2026-11-29", shipDate: null, reason: null, needsPerson: false },
    { id: "L-3", brand: "harbour-paper", customer: "cedar-row-studio", orderedAt: "2026-11-18", promisedShipDate: "2026-11-26", shipDate: null, reason: null, needsPerson: true, flag: "no ship date given" },
    { id: "L-4", brand: "harbour-paper", customer: "other-shop.example", orderedAt: "2026-11-25", promisedShipDate: "2026-12-01", shipDate: "2026-11-30", reason: null, needsPerson: false },
  ];

  const byBrand = await mcp!.callTool({ name: "which_orders_are_late", args: { brand: "northline-ceramics", asOf: "2026-12-04" }, getLines: () => lines, token: TOKEN });
  assert.deepEqual(byBrand.orders.map((o) => o.lineId), ["L-2"], "a date the supplier gave is not 'late' in the same way an unknown one is");
  assert.ok(byBrand.notes.some((n) => n.includes("L-1")), "the answer names what it left out and why, so the caller is not misled");

  const byCustomer = await mcp!.callTool({ name: "which_orders_are_late", args: { customer: "cedar-row-studio", asOf: "2026-12-04" }, getLines: () => lines, token: TOKEN });
  assert.deepEqual(byCustomer.orders.map((o) => o.lineId).sort(), ["L-2", "L-3"]);
  const flagged = byCustomer.orders.find((o) => o.lineId === "L-3")!;
  assert.equal(flagged.needsPerson, true, "a line the agent could not read is shown as needing a person, not as an answer");
  assert.ok(!byBrand.orders.some((o) => (o.reason ?? "").includes("fabric")), "the answer holds only what was said");
});

test("the tool needs a sign-in even when the caller knows the data", { skip: HAVE ? false : SKIP }, async () => {
  const out = await mcp!.callTool({ name: "which_orders_are_late", args: { brand: "northline-ceramics", asOf: "2026-12-04" }, getLines: () => [], token: null });
  assert.equal(out.error, "sign in", "no token, no answer");
});

test("it answers for one brand or one customer, never for everything at once", { skip: HAVE ? false : SKIP }, async () => {
  const out = await mcp!.callTool({ name: "which_orders_are_late", args: { asOf: "2026-12-04" }, getLines: () => [], token: TOKEN });
  assert.equal(out.error, "name a brand or a customer", "a question with no subject is not answered by guessing one");
});
