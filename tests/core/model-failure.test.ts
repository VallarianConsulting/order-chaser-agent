// A model that cannot be reached is not a licence to guess. The line is flagged for a person with the failure named.
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseReply } from "../../src/reply-parse.ts";
import { openDecisionLog } from "../../src/decision-log.ts";

test("an unreachable model leaves the line with a person, and says which", async () => {
  const log = openDecisionLog();
  const broken = { extract: async () => { throw new Error("model call failed: 500"); } };
  const out = await parseReply({ text: "Probably next week for L-9.", lineId: "L-9", model: broken, log });
  assert.equal(out.shipDate, null);
  assert.match(out.flag ?? "", /model could not be read/i);
  assert.equal(out.needsPerson, true);
  assert.ok(log.entries().some((e) => e.lineId === "L-9" && /model could not be read/i.test(e.basis)));
});

test("a date the reply itself states still stands when the model is down", async () => {
  const broken = { extract: async () => { throw new Error("offline"); } };
  const out = await parseReply({ text: "Line L-9 ships 2026-12-11.", lineId: "L-9", model: broken });
  assert.equal(out.shipDate, "2026-12-11", "what the supplier wrote is not the model's work");
  assert.equal(out.needsPerson, false);
});
