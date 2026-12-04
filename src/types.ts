// The shapes every part of this repo shares. Nothing here is invented by the agent: a ship date is either the
// supplier's own date or null, and a reason is either the model's answer or a clause quoted from the reply.

export type OrderLine = {
  id: string;
  brand: string;
  customer: string;
  orderedAt: string;            // YYYY-MM-DD
  promisedShipDate: string | null; // the date the supplier agreed to; null when the email never gave one
  shipDate: string | null;      // the date the supplier has actually given; null when none was given
  reason: string | null;        // the supplier's words, quoted when they were quoted
  needsPerson: boolean;         // a person decides this one, the agent does not
  flag?: string | null;         // what is missing or vague, named
};

export type DecisionKind = "accepted" | "flagged" | "sent" | "refused" | "report";

export type Decision = {
  at: string;
  kind: DecisionKind;
  brand?: string;
  lineId?: string;
  decision: string;
  basis: string;                // what it was based on: the reply text, the model's answer, the clock
};

export type DecisionLog = {
  record: (d: Omit<Decision, "at">) => Decision;
  entries: () => Decision[];
};

export type ModelClient = {
  extract: (text: string) => Promise<{ shipDate: string | null; reason: string | null }>;
};
