// Reply parsing: a ship date and a reason per line. The rule this file exists to hold is that the agent may read a
// reply but may not improve it — a date that is not in the reply is not a fact, and a reason is either the model's
// answer or the supplier's own clause quoted, never a paraphrase. Anything missing or vague goes to a person with
// the exact thing named.
import type { DecisionLog, ModelClient } from "./types.ts";

const DATE = /(\d{4}-\d{2}-\d{2})/;
/** A cause clause, quoted as written. Only these words count as the supplier giving a reason. */
const CAUSE = /\b([a-z][a-z '’-]{2,40}?(?:was down|delayed|not landed|out of stock|held|on backorder))\b/i;

export type ParseResult = {
  lineId: string;
  shipDate: string | null;
  reason: string | null;
  flag: string | null;
  needsPerson: boolean;
  evidence: string | null;
};

/** The clause a date came from, so a person can check the decision without reading the whole mailbox again. */
function clauseContaining(text: string, value: string): string | null {
  for (const part of text.split(/[.;\n]/)) {
    if (part.includes(value)) return part.trim();
  }
  return null;
}

export async function parseReply(args: {
  text: string;
  lineId: string;
  model: ModelClient;
  at?: string;
  log?: DecisionLog;
}): Promise<ParseResult> {
  const { text, lineId, model, log } = args;
  const stated = DATE.exec(text)?.[1] ?? null;

  if (stated) {
    const clause = clauseContaining(text, stated);
    const reason = CAUSE.exec(text)?.[1]?.trim() ?? null;
    const result: ParseResult = { lineId, shipDate: stated, reason, flag: null, needsPerson: false, evidence: clause };
    log?.record({ kind: "accepted", lineId, decision: `ship date ${stated}`, basis: clause ?? "the reply states the date" });
    return result;
  }

  let answer: { shipDate: string | null; reason: string | null };
  try {
    answer = await model.extract(text);
  } catch (e) {
    const flag = "the model could not be read, so nothing here is known";
    log?.record({ kind: "flagged", lineId, decision: "left for a person", basis: `${flag}: ${String((e as Error).message).slice(0, 120)}` });
    return { lineId, shipDate: null, reason: CAUSE.exec(text)?.[1]?.trim() ?? null, flag, needsPerson: true, evidence: null };
  }
  const reason = answer?.reason ?? CAUSE.exec(text)?.[1]?.trim() ?? null;
  // The model's date is a reading, not the supplier's word. It is never stored as a ship date: a person sees it.
  const flag = answer?.shipDate ? "vague date: the model read one, the reply did not state one" : "no ship date given";
  log?.record({ kind: "flagged", lineId, decision: "left for a person", basis: flag });
  return { lineId, shipDate: null, reason, flag, needsPerson: true, evidence: null };
}
