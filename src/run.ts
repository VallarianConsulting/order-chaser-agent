#!/usr/bin/env node
// One day, run for real: read the inbox, parse each reply, decide what to ask, log every decision, write the
// morning report as a diff against the last run, and save the state the next morning diffs against.
import { openDecisionLog } from "./decision-log.ts";
import { modelClient } from "./model.ts";
import { runDay } from "./pipeline.ts";
import { readLines, writeLines } from "./state.ts";

const env = process.env;

const toMinutes = (value: string): number => {
  const [h, m] = value.split(":").map((n) => Number(n));
  if (!Number.isFinite(h) || !Number.isFinite(m)) throw new Error(`business hour "${value}" is not HH:MM`);
  return h * 60 + m;
};

const hours = {
  startMinutes: toMinutes(env.ORDER_CHASER_HOURS_START ?? "09:00"),
  endMinutes: toMinutes(env.ORDER_CHASER_HOURS_END ?? "17:00"),
  utcOffsetMinutes: Number(env.ORDER_CHASER_TZ_OFFSET_MINUTES ?? 0),
};

const statePath = env.ORDER_CHASER_STATE ?? ".state/lines.json";
const logPath = env.ORDER_CHASER_LOG ?? ".state/decisions.jsonl";
const inboxDir = env.ORDER_CHASER_INBOX ?? new URL("../fixtures/inbox/", import.meta.url);

const previous = readLines(statePath);
const log = openDecisionLog(logPath);

const run = await runDay({
  inboxDir,
  yesterday: previous.lines,
  model: modelClient({ env }),
  now: env.ORDER_CHASER_NOW ?? new Date().toISOString(),
  businessHours: hours,
  log,
});

writeLines(statePath, run.lines);

console.log(`Morning report ${run.report.generatedAt.slice(0, 10)}`);
console.log(`  new dates:    ${run.report.newDates.map((r) => `${r.lineId} ${r.to}`).join(", ") || "none"}`);
console.log(`  still waiting: ${run.report.stillWaiting.map((r) => r.lineId).join(", ") || "none"}`);
console.log(`  slipped again: ${run.report.slippedAgain.map((r) => `${r.lineId} ${r.from} -> ${r.to}`).join(", ") || "none"}`);
console.log(`  needs a person: ${run.report.needsPerson.map((r) => `${r.lineId} (${r.why})`).join(", ") || "none"}`);
if (run.skipped) console.log(`\nFollow-up: nothing sent — ${run.skipped}`);
else for (const s of run.sends) console.log(`\nFollow-up for ${s.brand}:\n${s.text}`);
console.log(`\n${log.entries().length} decisions logged to ${logPath}`);
