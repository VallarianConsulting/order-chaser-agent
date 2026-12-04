// When nothing has been recorded yet, the server says that. It does not answer "no orders are late", which would be
// a claim about a thing it never looked at.
import { mkdirSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

import { sdkAvailable, SKIP } from "./needs-sdk.ts";
import { readLines, writeLines } from "../../src/state.ts";

const HAVE = await sdkAvailable();
const mcp = HAVE ? await import("../../src/mcp-server.ts") : null;

const tmp = new URL("../../.tmp-state/", import.meta.url);
mkdirSync(tmp, { recursive: true });

test("an empty state is reported as nothing recorded, not as nothing late", { skip: HAVE ? false : SKIP }, () => {
  const out = mcp!.answerFor({ brand: "northline-ceramics", asOf: "2026-12-04", getLines: () => [], recorded: false });
  assert.deepEqual(out.orders, []);
  assert.match(out.notes.join(" "), /nothing recorded yet/i);
  assert.ok(!/no orders are late/i.test(out.notes.join(" ") + JSON.stringify(out)), "it cannot claim the negative");
});

test("the state written by a run is what the server reads back", { skip: HAVE ? false : SKIP }, () => {
  const path = new URL("lines.json", tmp).pathname;
  const lines = [{ id: "L-2", brand: "northline-ceramics", customer: "cedar-row-studio", orderedAt: "2026-11-20", promisedShipDate: "2026-11-29", shipDate: null, reason: null, needsPerson: false }];
  writeLines(path, lines);
  const read = readLines(path);
  assert.equal(read.recorded, true);
  assert.deepEqual(read.lines, lines);
  const out = mcp!.answerFor({ brand: "northline-ceramics", asOf: "2026-12-04", getLines: () => read.lines, recorded: true });
  assert.deepEqual(out.orders.map((o) => o.lineId), ["L-2"]);
});
