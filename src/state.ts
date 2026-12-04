// What the run leaves behind, so the next morning can diff against it and the MCP server can answer from it.
// A missing file is not treated as "no orders": it is reported as nothing recorded yet.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

import type { OrderLine } from "./types.ts";

export function readLines(path: string): { lines: OrderLine[]; recorded: boolean } {
  if (!existsSync(path)) return { lines: [], recorded: false };
  return { lines: JSON.parse(readFileSync(path, "utf8")) as OrderLine[], recorded: true };
}

export function writeLines(path: string, lines: OrderLine[]): void {
  writeFileSync(path, JSON.stringify(lines, null, 2) + "\n");
}
