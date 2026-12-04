// The read-only remote MCP server: one tool, and it answers only for a signed-in caller.
// The protocol itself comes from the official SDK (src/serve.ts wires the SDK transport for real clients); this file
// holds the two things that are ours — the sign-in check and the one tool's answer — so both can be tested without a
// network. Nothing here can change anything: the tool is read-only and the answer is only what the replies said.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

import { isLate } from "./lateness.ts";
import type { OrderLine } from "./types.ts";

export const TOOL = "which_orders_are_late";
const DESCRIPTION = "Which of one brand's or one customer's orders are late as of a date. Read-only. It answers with what the supplier actually said; a line the agent could not read is shown as needing a person, never as an answer.";

const INPUT_SCHEMA = {
  type: "object",
  properties: {
    brand: { type: "string", description: "the brand to answer for" },
    customer: { type: "string", description: "or the customer to answer for" },
    asOf: { type: "string", description: "YYYY-MM-DD; the date late is measured against" },
  },
  required: ["asOf"],
  additionalProperties: false,
} as const;

export const toolNames = (): string[] => [TOOL];

/** The sign-in: one bearer token, compared as it is. No token, no answer. Both the web handler and the node server
 * go through this one rule, so there is no path that skips it. */
export function authorizeHeader(header: string | null | undefined, token: string): string | null {
  const match = /^Bearer\s+(.+)$/i.exec(header ?? "");
  if (!match) return null;
  return match[1] === token ? token : null;
}

export function authorize(req: Request, token: string): string | null {
  return authorizeHeader(req.headers.get("authorization"), token);
}

export type AnswerRow = {
  lineId: string;
  brand: string;
  customer: string;
  agreed: string | null;
  given: string | null;
  status: "late" | "nothing was agreed yet";
  reason: string | null;
  needsPerson: boolean;
};

export type Answer = { asOf: string; for: Record<string, string>; orders: AnswerRow[]; notes: string[]; error?: string };

export function answerFor(args: { brand?: string; customer?: string; asOf: string; getLines: () => OrderLine[]; recorded?: boolean }): Answer {
  const { brand, customer, asOf, getLines, recorded = true } = args;
  if (!brand && !customer) return { asOf, for: {}, orders: [], notes: [], error: "name a brand or a customer" };
  if (!recorded) {
    // Saying "nothing is late" would be a claim about a store the agent has never read. It says what is not known.
    return { asOf, for: { ...(brand ? { brand } : {}), ...(customer ? { customer } : {}) }, orders: [], notes: ["nothing recorded yet — no reply has been read for this brand or customer"] };
  }
  const scoped = getLines().filter((l) => (brand ? l.brand === brand : true) && (customer ? l.customer === customer : true));

  const orders: AnswerRow[] = [];
  const notes: string[] = [];
  for (const l of scoped) {
    if (l.shipDate) {
      const given = l.shipDate;
      if (given <= asOf) orders.push({ lineId: l.id, brand: l.brand, customer: l.customer, agreed: l.promisedShipDate, given, status: "late", reason: l.reason, needsPerson: l.needsPerson });
      else notes.push(`${l.id} is not counted as late: the supplier gave ${given}, which has not passed as of ${asOf}.`);
      continue;
    }
    if (!l.promisedShipDate) { orders.push({ lineId: l.id, brand: l.brand, customer: l.customer, agreed: null, given: null, status: "nothing was agreed yet", reason: l.reason, needsPerson: l.needsPerson }); continue; }
    if (isLate(l, asOf)) orders.push({ lineId: l.id, brand: l.brand, customer: l.customer, agreed: l.promisedShipDate, given: null, status: "late", reason: l.reason, needsPerson: l.needsPerson });
  }

  return { asOf, for: { ...(brand ? { brand } : {}), ...(customer ? { customer } : {}) }, orders, notes };
}

/** The tool itself. A caller with no token gets the sign-in message, not an answer. */
export async function callTool(args: { name: string; args: Record<string, unknown>; getLines: () => OrderLine[]; recorded?: boolean; token: string | null }): Promise<Answer> {
  if (!args.token) return { asOf: "", for: {}, orders: [], notes: [], error: "sign in" };
  if (args.name !== TOOL) return { asOf: "", for: {}, orders: [], notes: [], error: `this server has one tool: ${TOOL}` };
  const a = args.args as { brand?: string; customer?: string; asOf: string };
  return answerFor({ brand: a.brand, customer: a.customer, asOf: a.asOf, getLines: args.getLines, recorded: args.recorded ?? true });
}

export function buildServer(deps: { getLines: () => OrderLine[]; recorded?: boolean; token: string }): Server {
  const server = new Server({ name: "order-chaser-agent", version: "1.0.0" }, { capabilities: { tools: {} } });

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: [{ name: TOOL, description: DESCRIPTION, inputSchema: INPUT_SCHEMA, annotations: { readOnlyHint: true } }],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const out = await callTool({ name: request.params.name, args: (request.params.arguments ?? {}) as Record<string, unknown>, getLines: deps.getLines, recorded: deps.recorded, token: deps.token });
    if (out.error) return { content: [{ type: "text", text: out.error }], isError: true };
    return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
  });

  return server;
}

/** The HTTP gate real clients hit: sign in first, then the tool. The protocol for a real client is the SDK transport's; this gate is the same rule in one place. */
export async function handleHttpRequest(req: Request, deps: { token: string; getLines: () => OrderLine[]; recorded?: boolean }): Promise<Response> {
  const token = authorize(req, deps.token);
  if (!token) return Response.json({ error: "sign in: this server answers only for a signed-in caller" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || body.method !== "tools/call") return Response.json({ error: "this server answers tools/list and tools/call" }, { status: 400 });

  const out = await callTool({ name: body.params?.name, args: (body.params?.arguments ?? {}) as Record<string, unknown>, getLines: deps.getLines, recorded: deps.recorded, token });
  if (out.error) return Response.json({ jsonrpc: "2.0", id: body.id, error: { code: -1, message: out.error } }, { status: 400 });
  return Response.json({ jsonrpc: "2.0", id: body.id, result: { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] } });
}
