// The real model client is injected, so it is testable without a key or a network. Two rules: a failed call throws
// (which the parser turns into a flag for a person), and the client reports only what the model answered.
import { test } from "node:test";
import assert from "node:assert/strict";

import { modelClient } from "../../src/model.ts";
import { parseReply } from "../../src/reply-parse.ts";

const fakeFetch = (status: number, body: unknown): typeof fetch =>
  async () => ({ ok: status < 400, status, json: async () => body }) as unknown as Response;

test("a failed model call throws with the status, so the line is flagged and not guessed", async () => {
  const client = modelClient({ env: { ANTHROPIC_API_KEY: "x", ORDER_CHASER_MODEL: "test-model" }, fetch: fakeFetch(500, {}) });
  await assert.rejects(() => client.extract("anything"), /model call failed: 500/);
  const out = await parseReply({ text: "Probably next week.", lineId: "L-7", model: client });
  assert.match(out.flag ?? "", /model could not be read/i);
  assert.equal(out.shipDate, null);
});

test("a working call returns the model's reading, which the parser still keeps as a reading", async () => {
  const client = modelClient({
    env: { ANTHROPIC_API_KEY: "x", ORDER_CHASER_MODEL: "test-model" },
    fetch: fakeFetch(200, { content: [{ type: "text", text: '{"shipDate":"2026-12-09","reason":"materials"}' }] }),
  });
  const answer = await client.extract("Probably next week.");
  assert.deepEqual(answer, { shipDate: "2026-12-09", reason: "materials" });
  const out = await parseReply({ text: "Probably next week.", lineId: "L-8", model: client });
  assert.equal(out.needsPerson, true, "a reading is flagged, never stored as the supplier's date");
  assert.equal(out.shipDate, null);
  assert.equal(out.reason, "materials", "the reason the model read is kept as the model's answer");
});

test("a key is required; without one the client says so instead of calling", async () => {
  const client = modelClient({ env: {}, fetch: fakeFetch(200, {}) });
  await assert.rejects(() => client.extract("anything"), /no model key/i);
});
