// The agent may read a reply, but it may not invent one. A ship date or a reason that is not in the reply is
// flagged for a person with the exact thing missing named — never filled in. These tests are the rule, in code.
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseReply } from "../../src/reply-parse.ts";

// The model client is injected. The stub answers with whatever a model would have returned, so nothing here
// talks to a model and nothing here depends on a network or a key.
const stubModel = (answer: unknown) => ({ extract: async (_text: string) => answer as { shipDate: string | null; reason: string | null } });

test("a reply that gives a reason but no date keeps the reason and flags the missing date", async () => {
  const out = await parseReply({
    text: "Line 101 is held — the fabric has not landed yet. We will send it soon.",
    lineId: "L-101",
    model: stubModel({ shipDate: null, reason: "fabric has not landed" }),
  });
  assert.equal(out.reason, "fabric has not landed", "what the reply actually said is kept");
  assert.equal(out.shipDate, null, "nothing is invented");
  assert.match(out.flag ?? "", /no ship date/i, "the thing that is missing is named");
  assert.equal(out.needsPerson, true);
});

test("a vague date is not turned into a fact even when the model offers one", async () => {
  const out = await parseReply({
    text: "Probably next week for line 102.",
    lineId: "L-102",
    model: stubModel({ shipDate: "2026-12-09", reason: "materials" }),
  });
  assert.equal(out.shipDate, null, "a model's guess is not a ship date");
  assert.match(out.flag ?? "", /vague/i, "it is flagged as vague, for a person");
  assert.equal(out.needsPerson, true);
});

test("a date the supplier actually gave is recorded, with the words it came from", async () => {
  const out = await parseReply({
    text: "Line 103 ships 2026-12-08, the press was down for two days.",
    lineId: "L-103",
    model: stubModel({ shipDate: null, reason: null }),
  });
  assert.equal(out.shipDate, "2026-12-08");
  assert.match(out.reason ?? "", /press was down/, "the reason is the reply's own clause, quoted, not written by the agent");
  assert.equal(out.needsPerson, false);
  assert.ok(out.evidence, "the phrase the date came from is kept so a person can check it");
});
