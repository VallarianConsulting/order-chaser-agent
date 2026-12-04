// Reading the inbox. An email is read as it is: brand and customer come from the addresses it was sent between,
// the agreed date and the line id come from the text. Where the email does not say something, that is what the
// result says — a line is flagged for a person, not completed.
import { readFileSync, readdirSync } from "node:fs";

import type { OrderLine } from "./types.ts";

export type Email = { file: string; from: string; to: string; date: string; subject: string; body: string };

export function readInbox(dir: string | URL): Email[] {
  const files = readdirSync(dir).filter((f) => f.endsWith(".eml")).sort();
  return files.map((file) => {
    const raw = readFileSync(new URL(file, dir), "utf8");
    // The header block is everything before the first blank line; a line of a body that reads like "Line L-1: 200
    // mugs" is not a header, and reading it as one is how a body line gets mistaken for metadata.
    const [headerBlock, body = ""] = raw.split(/\r?\n\r?\n/, 2);
    const headers = new Map<string, string>();
    for (const line of headerBlock.split(/\r?\n/)) {
      const m = /^([A-Za-z-]+):\s*(.*)$/.exec(line);
      if (m) headers.set(m[1].toLowerCase(), m[2]);
    }
    return {
      file,
      from: headers.get("from") ?? "",
      to: headers.get("to") ?? "",
      date: headers.get("date") ?? "",
      subject: headers.get("subject") ?? "",
      body: body.trim(),
    };
  });
}

/** The brand or customer an email was between: the label of its address, nothing guessed. */
const party = (address: string): string => {
  const at = address.lastIndexOf("@");
  if (at < 1) return "";
  return address.slice(at + 1).split(".")[0];
};

const LINE_ID = /\b(L-\d+)\b/;
const DATE = /(\d{4}-\d{2}-\d{2})/;

export type ParsedOrder = {
  brand: string;
  customer: string;
  orderedAt: string;
  lines: OrderLine[];
  needsPerson: boolean;
  flag: string | null;
};

export function orderFromEmail(email: Email): ParsedOrder {
  const brand = party(email.from);
  const customer = party(email.to);
  const lines: OrderLine[] = [];
  let flag: string | null = null;

  for (const raw of email.body.split(/\r?\n/).filter((l) => l.trim())) {
    const id = LINE_ID.exec(raw)?.[1];
    if (!id) continue;
    const agreed = DATE.exec(raw)?.[1] ?? null;
    if (!agreed) {
      flag = "no agreed ship date";
      lines.push({ id, brand, customer, orderedAt: email.date, promisedShipDate: null, shipDate: null, reason: null, needsPerson: true, flag });
      continue;
    }
    lines.push({ id, brand, customer, orderedAt: email.date, promisedShipDate: agreed, shipDate: null, reason: null, needsPerson: false });
  }

  return { brand, customer, orderedAt: email.date, lines, needsPerson: Boolean(flag), flag };
}

export type ParsedReplyTarget = { lineId: string | null; flag: string | null };

export function replyFromEmail(email: Email): ParsedReplyTarget {
  const id = LINE_ID.exec(email.body)?.[1] ?? null;
  return { lineId: id, flag: id ? null : "cannot be attributed to a line" };
}
