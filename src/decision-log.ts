// Every decision, including the decision to send nothing. The log is the record a person can read afterwards:
// what was decided, and what it was based on. It appends one JSON line per decision when a path is given; without
// a path it is in memory, which is what the tests use.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

import type { Decision, DecisionKind, DecisionLog } from "./types.ts";

export function openDecisionLog(path?: string, clock: () => string = () => new Date().toISOString()): DecisionLog {
  const entries: Decision[] = path && existsSync(path)
    ? readFileSync(path, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as Decision)
    : [];

  return {
    record(d: Omit<Decision, "at">): Decision {
      const e: Decision = { at: clock(), ...d };
      entries.push(e);
      if (path) appendFileSync(path, JSON.stringify(e) + "\n");
      return e;
    },
    entries: () => entries,
  };
}

/** Decisions for one day, in the business timezone the caller is working in. */
export const decisionsOnDay = (log: DecisionLog, day: string, kind: DecisionKind): Decision[] =>
  log.entries().filter((e) => e.kind === kind && dayOf(e.at, 0) === day);

/** The date a timestamp is "on" for the business — a follow-up day is the business's day, not UTC's. */
export function dayOf(at: string, utcOffsetMinutes: number): string {
  const t = new Date(at);
  const local = new Date(t.getTime() + utcOffsetMinutes * 60_000);
  return local.toISOString().slice(0, 10);
}

export function minutesOfDay(at: string, utcOffsetMinutes: number): number {
  const t = new Date(at);
  const local = new Date(t.getTime() + utcOffsetMinutes * 60_000);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
}
