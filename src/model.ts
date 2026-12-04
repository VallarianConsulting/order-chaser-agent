// The model client the product uses. It is injected everywhere it is needed, so a test can run a whole day with a
// stub. Nothing in this repo holds a key; it comes from the environment (see .env.example).
import type { ModelClient } from "./types.ts";

const SYSTEM = [
  "Read the supplier's reply about a production order and report only what the reply itself states.",
  "shipDate: the date the reply states, as YYYY-MM-DD, or null. Do not infer, round or estimate a date.",
  "reason: the reason the reply gives, in its own words, or null.",
  'Answer with JSON only: {"shipDate": string | null, "reason": string | null}.',
].join("\n");

export function modelClient(opts: { env?: Record<string, string | undefined>; fetch?: typeof fetch } = {}): ModelClient {
  const env = opts.env ?? process.env;
  const call = opts.fetch ?? fetch;

  return {
    async extract(text: string): Promise<{ shipDate: string | null; reason: string | null }> {
      const key = env.ANTHROPIC_API_KEY;
      if (!key) throw new Error("no model key: nothing is read without one");

      const res = await call("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: env.ORDER_CHASER_MODEL ?? "claude-sonnet-4-5",
          max_tokens: 200,
          system: SYSTEM,
          messages: [{ role: "user", content: text }],
        }),
      });

      if (!res.ok) throw new Error(`model call failed: ${res.status}`);
      const data = await res.json();
      const answer = (data?.content?.[0]?.text ?? "").trim();
      let parsed: unknown = null;
      try { parsed = JSON.parse(answer); } catch { parsed = null; }
      if (!parsed || typeof parsed !== "object") throw new Error("the model did not answer in the shape asked for");
      const p = parsed as Record<string, unknown>;
      return {
        shipDate: typeof p.shipDate === "string" ? p.shipDate : null,
        reason: typeof p.reason === "string" ? p.reason : null,
      };
    },
  };
}
