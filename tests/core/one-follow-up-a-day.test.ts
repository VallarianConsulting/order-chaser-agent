// One grouped follow-up per day, inside business hours. The decision log is what makes "already sent today" true —
// there is no separate flag, and a run outside the hours says plainly why it did nothing.
import { test } from "node:test";
import assert from "node:assert/strict";

import { planFollowup } from "../../src/followup.ts";
import { openDecisionLog } from "../../src/decision-log.ts";

const HOURS = { startMinutes: 9 * 60, endMinutes: 17 * 60, utcOffsetMinutes: 0 };

const lateLine = (id: string, brand: string, promised: string) => ({
  id,
  brand,
  customer: `customer-${brand.toLowerCase()}`,
  orderedAt: "2026-11-20",
  promisedShipDate: promised,
  shipDate: null,
  reason: null,
  needsPerson: false,
});

const lines = [lateLine("L-1", "Northline Ceramics", "2026-11-27"), lateLine("L-2", "Northline Ceramics", "2026-11-29"), lateLine("L-3", "Harbour Paper", "2026-11-25")];

test("inside the hours: one message per brand, not one per line", () => {
  const log = openDecisionLog();
  const run = planFollowup({ lines, now: "2026-12-04T10:00:00Z", businessHours: HOURS, log });
  assert.equal(run.sends.length, 2);
  assert.deepEqual(run.sends.map((s) => s.brand).sort(), ["Harbour Paper", "Northline Ceramics"]);
  assert.deepEqual(run.sends.find((s) => s.brand === "Northline Ceramics")!.lineIds, ["L-1", "L-2"]);
  assert.equal(run.skipped, null);
});

test("the same day, a later run sends nothing", () => {
  const log = openDecisionLog();
  planFollowup({ lines, now: "2026-12-04T10:00:00Z", businessHours: HOURS, log });
  const second = planFollowup({ lines, now: "2026-12-04T14:30:00Z", businessHours: HOURS, log });
  assert.equal(second.sends.length, 0);
  assert.match(second.skipped ?? "", /already sent today/i);
});

test("outside the hours it does nothing, and says why", () => {
  const log = openDecisionLog();
  const run = planFollowup({ lines, now: "2026-12-04T18:30:00Z", businessHours: HOURS, log });
  assert.equal(run.sends.length, 0);
  assert.match(run.skipped ?? "", /outside business hours/i);
});

test("the next day inside the hours it sends again", () => {
  const log = openDecisionLog();
  planFollowup({ lines, now: "2026-12-04T10:00:00Z", businessHours: HOURS, log });
  const next = planFollowup({ lines, now: "2026-12-05T09:30:00Z", businessHours: HOURS, log });
  assert.equal(next.sends.length, 2);
});

test("a line the agent could not read is asked about, never stated as a fact", () => {
  const log = openDecisionLog();
  const flagged = { ...lateLine("L-4", "Northline Ceramics", "2026-11-30"), needsPerson: true, flag: "no ship date given" };
  const run = planFollowup({ lines: [...lines, flagged], now: "2026-12-04T10:00:00Z", businessHours: HOURS, log });
  const message = run.sends.find((s) => s.brand === "Northline Ceramics")!;
  assert.ok(message.text.includes("L-4"));
  assert.match(message.text, /no date given yet/i, "it asks, it does not claim");
  assert.ok(!/\b2026-12-\d\d/.test(message.text), "no date the supplier did not give appears in the message");
});
