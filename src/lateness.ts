// Late, in one definition both the follow-up and the report use: the date the supplier agreed to has passed and
// nothing has been given. A date that was given and is later than what was agreed is a slip.
import type { OrderLine } from "./types.ts";

export const isLate = (line: OrderLine, today: string): boolean => Boolean(line.promisedShipDate) && line.promisedShipDate! < today && !line.shipDate;

export const isSlipped = (line: OrderLine): boolean => Boolean(line.shipDate) && Boolean(line.promisedShipDate) && line.shipDate! > line.promisedShipDate!;

/** A line the follow-up has to ask about: nothing is known, nothing was ever agreed, or what was given is later than
 * what was agreed. A line whose date the agent only read (a flagged reading) is still open, so it is asked about too. */
export const isChasable = (line: OrderLine, today: string): boolean => isLate(line, today) || isSlipped(line) || !line.promisedShipDate;
