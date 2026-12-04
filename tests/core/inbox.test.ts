// The inbox is what the agent reads: order emails and replies. Two rules here are the same rule as everywhere
// else — an email that does not say something is flagged for a person, not completed by the agent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readInbox, orderFromEmail, replyFromEmail } from "../../src/inbox.ts";

const dir = new URL("../../fixtures/inbox/", import.meta.url);

test("the fixture inbox reads", () => {
  const emails = readInbox(dir);
  assert.equal(emails.length, 5, "the fixtures are the whole test: two orders, two replies, one that cannot be read");
  assert.ok(emails.every((e) => e.from && e.subject && e.body), "every fixture is a readable email");
  assert.ok(!emails.some((e) => /\.(com|net|org)\b/.test(e.from)), "the fixture addresses are fictional, not a real domain");
});

test("an order email gives the line, the brand, the customer and the agreed date", () => {
  const e = readInbox(dir).find((x) => x.subject.includes("NL-4471"))!;
  const order = orderFromEmail(e);
  assert.equal(order.brand, "northline-ceramics");
  assert.equal(order.customer, "cedar-row-studio");
  assert.equal(order.orderedAt, "2026-11-20");
  assert.equal(order.lines.length, 2);
  assert.deepEqual(order.lines[0], { id: "L-1", brand: "northline-ceramics", customer: "cedar-row-studio", orderedAt: "2026-11-20", promisedShipDate: "2026-11-27", shipDate: null, reason: null, needsPerson: false });
});

test("an order email that does not state an agreed date is flagged, not filled in", () => {
  const e = readInbox(dir).find((x) => x.subject.includes("HP-2210"))!;
  const order = orderFromEmail(e);
  assert.equal(order.needsPerson, true);
  assert.match(order.flag ?? "", /no agreed ship date/i);
  assert.equal(order.lines[0].promisedShipDate, null, "nothing is invented");
});

test("a reply that names no line is flagged, not attached to a line", () => {
  const e = readInbox(dir).find((x) => x.subject === "Re: production update")!;
  const reply = replyFromEmail(e);
  assert.equal(reply.lineId, null);
  assert.match(reply.flag ?? "", /cannot be attributed/i);
});
