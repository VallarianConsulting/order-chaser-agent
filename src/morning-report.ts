// The morning report is a diff against yesterday's report, not a fresh list: what is newly known, what is still
// waiting, and what slipped again. A date pulled forward is a change, not a slip — the report must not turn good
// news into bad news. A line flagged for a person is listed as needing a person, never as an answer.
import { isLate } from "./lateness.ts";
import type { OrderLine } from "./types.ts";

export type ReportRow = { lineId: string; brand: string; customer: string; from?: string | null; to?: string | null; direction?: "earlier" | "later"; why?: string };

export type MorningReport = {
  generatedAt: string;
  newDates: ReportRow[];
  changedDates: ReportRow[];
  stillWaiting: ReportRow[];
  slippedAgain: ReportRow[];
  needsPerson: ReportRow[];
};

export function morningReport(args: { today: OrderLine[]; yesterday: OrderLine[]; generatedAt: string }): MorningReport {
  const { today, yesterday, generatedAt } = args;
  const prior = new Map(yesterday.map((l) => [l.id, l]));
  const day = generatedAt.slice(0, 10);
  const row = (l: OrderLine, extra: Record<string, unknown> = {}): ReportRow => ({
    lineId: l.id, brand: l.brand, customer: l.customer, ...extra,
  });

  const report: MorningReport = { generatedAt, newDates: [], changedDates: [], stillWaiting: [], slippedAgain: [], needsPerson: [] };

  for (const l of today) {
    const was = prior.get(l.id);
    if (l.needsPerson) {
      report.needsPerson.push(row(l, { why: l.flag ?? "flagged for a person" }));
      continue;
    }
    if (l.shipDate && !was?.shipDate) {
      report.newDates.push(row(l, { from: null, to: l.shipDate, why: l.reason ?? undefined }));
      continue;
    }
    if (l.shipDate && was?.shipDate && l.shipDate !== was.shipDate) {
      const direction = l.shipDate > was.shipDate ? "later" : "earlier";
      const r = row(l, { from: was.shipDate, to: l.shipDate, direction, why: l.reason ?? undefined });
      report.changedDates.push(r);
      if (direction === "later") report.slippedAgain.push(r);   // "again" = later than the date yesterday's report held
      continue;
    }
    if (!l.shipDate && !was?.shipDate && isLate(l, day)) report.stillWaiting.push(row(l, { why: l.reason ?? undefined }));
  }

  return report;
}
