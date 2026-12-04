// The whole shape in one run: read the inbox, parse each reply, decide what to ask, log every decision, and diff
// the morning report against yesterday. The stub model is the only "model" here; nothing in this test needs a key.
import { test } from "node:test";
import assert from "node:assert/strict";

import { runDay } from "../../src/pipeline.ts";
import { openDecisionLog } from "../../src/decision-log.ts";

const HOURS = { startMinutes: 9 * 60, endMinutes: 17 * 60, utcOffsetMinutes: 0 };
const dir = new URL("../../fixtures/inbox/", import.meta.url);

// A stub model: it answers what a model would answer for the fixture text, so the test shows what the agent does
// with a model's reading — which is to keep it as a reading, not as a fact.
const stubModel = { extract: async (text: string) => ({ shipDate: /next week/.test(text) ? "2026-12-09" : null, reason: /held|press/.test(text) ? (text.match(/(press was down|paper has not landed)/)?.[1] ?? null) : null }) };

test("a day run: parses, asks once per brand, logs every decision, and reports the diff", async () => {
  const log = openDecisionLog();
  const yesterday = [
    { id: "L-1", brand: "northline-ceramics", customer: "cedar-row-studio", orderedAt: "2026-11-20", promisedShipDate: "2026-11-27", shipDate: null, reason: null, needsPerson: false },
    { id: "L-3", brand: "harbour-paper", customer: "cedar-row-studio", orderedAt: "2026-11-18", promisedShipDate: "2026-11-26", shipDate: null, reason: null, needsPerson: false },
  ];
  const out = await runDay({ inboxDir: dir, yesterday, model: stubModel, now: "2026-12-04T09:30:00Z", businessHours: HOURS, log });

  assert.equal(out.lines.length, 3, "three lines are known from the inbox");
  const kinds = log.entries().map((e) => e.kind);
  assert.ok(kinds.includes("accepted"), "the date the supplier gave is accepted");
  assert.ok(kinds.includes("flagged"), "the vague reply and the missing date are flagged");
  assert.ok(kinds.includes("sent"), "one grouped follow-up was planned");
  assert.equal(out.sends.length, 2, "one per brand, inside the hours");

  // The report buckets come from yesterday's snapshot, not from a re-listing.
  assert.deepEqual(out.report.newDates.map((r) => r.lineId), ["L-1"]);
  assert.deepEqual(out.report.needsPerson.map((r) => r.lineId).sort(), ["L-3"]);

  // Nothing invented: no message carries a date the supplier did not write.
  for (const s of out.sends) assert.ok(!/2026-12-09/.test(s.text), "the model's reading of 'next week' never reaches a message");
});

test("the same day, run again: nothing is sent and the log says why", async () => {
  const log = openDecisionLog();
  const first = await runDay({ inboxDir: dir, yesterday: [], model: stubModel, now: "2026-12-04T09:30:00Z", businessHours: HOURS, log });
  const second = await runDay({ inboxDir: dir, yesterday: first.lines, model: stubModel, now: "2026-12-04T11:00:00Z", businessHours: HOURS, log });
  assert.equal(first.sends.length, 2);
  assert.equal(second.sends.length, 0);
  assert.match(second.skipped ?? "", /already sent today/i, "the second run says what it decided and why");
  assert.ok(log.entries().some((e) => e.kind === "refused" && /already sent today/i.test(e.decision)));
});
