// One day, in order: read the inbox, work out what each reply says, decide what to ask, log every decision, and
// diff the morning report against yesterday. Everything it needs is passed in — the inbox directory, the model
// client, the clock, the business hours, the log — so a test can run a whole day with a stub model and a fixed time.
import { dayOf } from "./decision-log.ts";
import { planFollowup } from "./followup.ts";
import { morningReport } from "./morning-report.ts";
import { orderFromEmail, readInbox, replyFromEmail } from "./inbox.ts";
import { parseReply } from "./reply-parse.ts";
import type { BusinessHours } from "./followup.ts";
import type { DecisionLog, ModelClient, OrderLine } from "./types.ts";

export type DayResult = {
  lines: OrderLine[];
  sends: { brand: string; lineIds: string[]; text: string }[];
  skipped: string | null;
  report: ReturnType<typeof morningReport>;
};

export async function runDay(args: {
  inboxDir: string | URL;
  yesterday: OrderLine[];
  model: ModelClient;
  now: string;
  businessHours: BusinessHours;
  log: DecisionLog;
}): Promise<DayResult> {
  const emails = readInbox(args.inboxDir);
  const lines: OrderLine[] = [];
  const byId = new Map<string, OrderLine>();

  // Orders first: a reply has to be attributed to a line that an order email named.
  for (const e of emails.filter((x) => !/^Re:/i.test(x.subject))) {
    const order = orderFromEmail(e);
    for (const l of order.lines) {
      lines.push(l);
      byId.set(l.id, l);
      args.log.record({
        kind: l.needsPerson ? "flagged" : "accepted",
        lineId: l.id,
        brand: l.brand,
        decision: l.needsPerson ? "left for a person" : `agreed ship date ${l.promisedShipDate}`,
        basis: l.needsPerson ? (l.flag ?? "the email gives no date") : `the order email ${e.file}`,
      });
    }
  }

  for (const e of emails.filter((x) => /^Re:/i.test(x.subject))) {
    const target = replyFromEmail(e);
    if (!target.lineId) {
      args.log.record({ kind: "flagged", decision: "left for a person", basis: target.flag ?? "the reply names no line" });
      continue;
    }
    const line = byId.get(target.lineId);
    if (!line) {
      args.log.record({ kind: "flagged", lineId: target.lineId, decision: "left for a person", basis: `the reply names ${target.lineId}, which no order email named` });
      continue;
    }
    const parsed = await parseReply({ text: e.body, lineId: line.id, model: args.model, log: args.log });
    line.shipDate = parsed.shipDate;
    line.reason = parsed.reason;
    line.needsPerson = parsed.needsPerson;
    line.flag = parsed.flag;
  }

  const run = planFollowup({ lines, now: args.now, businessHours: args.businessHours, log: args.log });
  const report = morningReport({ today: lines, yesterday: args.yesterday, generatedAt: args.now });
  args.log.record({ kind: "report", decision: `morning report ${dayOf(args.now, args.businessHours.utcOffsetMinutes)}`, basis: `diffed against ${args.yesterday.length} lines from yesterday` });

  return { lines, sends: run.sends, skipped: run.skipped, report };
}
