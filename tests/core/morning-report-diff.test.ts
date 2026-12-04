// The morning report is a diff, not a list: what is new, what is still waiting, and what slipped again.
// A date that moved earlier is not "slipped again" — the report must not make bad news out of good news.
import { test } from "node:test";
import assert from "node:assert/strict";

import { morningReport } from "../../src/morning-report.ts";

const line = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  brand: "Northline Ceramics",
  customer: "Cedar Row Studio",
  orderedAt: "2026-11-20",
  promisedShipDate: "2026-11-27",
  shipDate: null,
  reason: null,
  needsPerson: false,
  ...over,
});

test("the three buckets, from yesterday's report", () => {
  const yesterday = [
    line("L-1"),                                   // nothing known yesterday
    line("L-2", { shipDate: "2026-12-06" }),       // known yesterday, unchanged today
    line("L-3", { shipDate: "2026-12-06" }),       // known yesterday, moved later today
    line("L-4", { shipDate: "2026-12-10" }),       // known yesterday, moved earlier today
  ];
  const today = [
    line("L-1", { shipDate: "2026-12-09", reason: "press was down" }),
    line("L-2", { shipDate: "2026-12-06" }),
    line("L-3", { shipDate: "2026-12-12", reason: "fabric delayed" }),
    line("L-4", { shipDate: "2026-12-05", reason: "pulled forward" }),
    line("L-5"),                                   // still nothing known
  ];

  const report = morningReport({ today, yesterday, generatedAt: "2026-12-04T07:00:00Z" });
  assert.deepEqual(report.newDates.map((r) => r.lineId), ["L-1"]);
  assert.deepEqual(report.stillWaiting.map((r) => r.lineId).sort(), ["L-5"]);
  assert.deepEqual(report.slippedAgain.map((r) => r.lineId), ["L-3"]);
  assert.ok(report.slippedAgain[0].from === "2026-12-06" && report.slippedAgain[0].to === "2026-12-12", "a slip names what it moved from and to");
});

test("a date pulled forward is reported as a change, not as a slip", () => {
  const yesterday = [line("L-4", { shipDate: "2026-12-10" })];
  const today = [line("L-4", { shipDate: "2026-12-05" })];
  const report = morningReport({ today, yesterday, generatedAt: "2026-12-04T07:00:00Z" });
  assert.deepEqual(report.slippedAgain, []);
  assert.equal(report.changedDates.find((r) => r.lineId === "L-4")!.direction, "earlier");
});

test("a line flagged for a person is listed as needing a person, never as an answer", () => {
  const flagged = { ...line("L-6"), needsPerson: true, flag: "no ship date given" };
  const report = morningReport({ today: [flagged], yesterday: [line("L-6")], generatedAt: "2026-12-04T07:00:00Z" });
  assert.deepEqual(report.needsPerson.map((r) => r.lineId), ["L-6"]);
  assert.match(report.needsPerson[0].why ?? "", /no ship date given/i);
  assert.ok(!report.newDates.some((r) => r.lineId === "L-6"), "a flagged line cannot appear as a date");
});
