// One grouped follow-up per brand per day, inside the business's own hours. The day is the business's day, not
// UTC's, and "already sent today" is read from the decision log rather than from a flag of its own — the log is
// the record. The message asks for a date; it never restates one, so nothing the supplier did not say can appear
// in it.
import { dayOf, minutesOfDay } from "./decision-log.ts";
import { isChasable, isSlipped } from "./lateness.ts";
import type { DecisionLog, OrderLine } from "./types.ts";

export type BusinessHours = { startMinutes: number; endMinutes: number; utcOffsetMinutes: number };

export type Send = { brand: string; lineIds: string[]; text: string };

export type FollowupResult = { sends: Send[]; skipped: string | null };

function messageText(brand: string, group: OrderLine[]): string {
  const lines = group.map((l) => {
    if (l.needsPerson) return `- ${l.id}: ${l.promisedShipDate ? `agreed ${l.promisedShipDate}, ` : ""}no date given yet — please confirm a ship date${l.reason ? `, noted: ${l.reason}` : ""}.`;
    if (!l.promisedShipDate) return `- ${l.id}: nothing was ever agreed. Please give a date.`;
    if (isSlipped(l)) return `- ${l.id}: you gave ${l.shipDate}, which is later than the ${l.promisedShipDate} you agreed. Please confirm.`;
    return `- ${l.id}: agreed ${l.promisedShipDate}, still nothing. Please confirm a ship date.`;
  });
  return [`${brand} — ${group.length} line${group.length === 1 ? "" : "s"} still open:`, ...lines].join("\n");
}

export function planFollowup(args: { lines: OrderLine[]; now: string; businessHours: BusinessHours; log: DecisionLog }): FollowupResult {
  const { lines, now, businessHours, log } = args;
  const offset = businessHours.utcOffsetMinutes;
  const day = dayOf(now, offset);
  const minute = minutesOfDay(now, offset);

  if (minute < businessHours.startMinutes || minute >= businessHours.endMinutes) {
    log.record({ kind: "refused", decision: "nothing sent", basis: `outside business hours: ${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")} local, hours are ${String(Math.floor(businessHours.startMinutes / 60)).padStart(2, "0")}:${String(businessHours.startMinutes % 60).padStart(2, "0")}-${String(Math.floor(businessHours.endMinutes / 60)).padStart(2, "0")}:${String(businessHours.endMinutes % 60).padStart(2, "0")}` });
    return { sends: [], skipped: "outside business hours" };
  }

  const open = lines.filter((l) => isChasable(l, day));
  if (!open.length) {
    log.record({ kind: "refused", decision: "nothing sent", basis: "no line is open today" });
    return { sends: [], skipped: "no line is open" };
  }

  const groups = new Map<string, OrderLine[]>();
  for (const l of open) groups.set(l.brand, [...(groups.get(l.brand) ?? []), l]);

  const sends: Send[] = [];
  let skipped: string | null = null;
  for (const [brand, group] of groups) {
    const already = log.entries().some((e) => e.kind === "sent" && e.brand === brand && dayOf(e.at, offset) === day);
    if (already) {
      skipped = `already sent today for ${brand}`;
      log.record({ kind: "refused", brand, decision: "nothing sent: already sent today", basis: `a send for ${brand} is logged on ${day}` });
      continue;
    }
    log.record({ kind: "sent", brand, decision: `grouped follow-up covering ${group.length} line${group.length === 1 ? "" : "s"}`, basis: `inside business hours on ${day}` });
    sends.push({ brand, lineIds: group.map((l) => l.id), text: messageText(brand, group) });
  }

  return { sends, skipped: sends.length ? null : skipped };
}
