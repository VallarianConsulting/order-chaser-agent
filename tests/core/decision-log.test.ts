// Every decision is logged, including the ones that decided nothing should be sent. A log that only holds the
// actions cannot answer "why was this line left to a person?".
import { test } from "node:test";
import assert from "node:assert/strict";

import { openDecisionLog } from "../../src/decision-log.ts";
import { parseReply } from "../../src/reply-parse.ts";
import { planFollowup } from "../../src/followup.ts";

const HOURS = { startMinutes: 9 * 60, endMinutes: 17 * 60, utcOffsetMinutes: 0 };

test("a date taken from the reply is logged with the words it came from", async () => {
  const log = openDecisionLog();
  await parseReply({ text: "Line 103 ships 2026-12-08, the press was down.", lineId: "L-103", model: { extract: async () => ({ shipDate: null, reason: null }) }, log });
  const e = log.entries().find((x) => x.lineId === "L-103")!;
  assert.equal(e.kind, "accepted");
  assert.equal(e.decision, "ship date 2026-12-08");
  assert.match(e.basis, /2026-12-08/, "the log names the phrase, not just the result");
});

test("a line left for a person is logged with the reason it was left", async () => {
  const log = openDecisionLog();
  await parseReply({ text: "Probably next week.", lineId: "L-104", model: { extract: async () => ({ shipDate: "2026-12-09", reason: "materials" }) }, log });
  const e = log.entries().find((x) => x.lineId === "L-104")!;
  assert.equal(e.kind, "flagged");
  assert.match(e.decision, /for a person/i);
  assert.match(e.basis, /vague|no date/i);
});

test("the decision not to send again is logged as a decision", () => {
  const log = openDecisionLog();
  const lines = [{ id: "L-1", brand: "Northline Ceramics", customer: "Cedar Row Studio", orderedAt: "2026-11-20", promisedShipDate: "2026-11-27", shipDate: null, reason: null, needsPerson: false }];
  planFollowup({ lines, now: "2026-12-04T10:00:00Z", businessHours: HOURS, log });
  planFollowup({ lines, now: "2026-12-04T15:00:00Z", businessHours: HOURS, log });
  const refused = log.entries().filter((x) => x.kind === "refused");
  assert.equal(refused.length, 1, "the second run's refusal is in the log");
  assert.match(refused[0].decision, /already sent today/i);
  assert.ok(log.entries().some((x) => x.kind === "sent" && x.brand === "Northline Ceramics"));
});
