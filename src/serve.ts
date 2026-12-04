#!/usr/bin/env node
// The remote MCP server as a real client reaches it: the protocol is the SDK's transport, and the sign-in gate is the
// same rule as everywhere else. Read-only — the only thing it can do is answer.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import { authorizeHeader, buildServer } from "./mcp-server.ts";
import { readLines } from "./state.ts";
import type { OrderLine } from "./types.ts";

async function readBody(req: IncomingMessage): Promise<unknown | null> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text.trim()) return undefined;
  try { return JSON.parse(text); } catch { return null; }
}

export async function startServer(opts: { token: string; getLines: () => OrderLine[]; recorded?: boolean; port?: number }): Promise<Server> {
  if (!opts.token) throw new Error("ORDER_CHASER_TOKEN is required: the server answers only for a signed-in caller");

  const http = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const token = authorizeHeader(req.headers.authorization, opts.token);
    if (!token) {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "sign in: this server answers only for a signed-in caller" }));
      return;
    }

    const body = req.method === "POST" ? await readBody(req) : undefined;
    if (body === null) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "the body is not JSON" }));
      return;
    }

    const server = buildServer({ token, getLines: opts.getLines, recorded: opts.recorded });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
    await transport.close();
    await server.close();
  });

  await new Promise<void>((resolve) => http.listen(opts.port ?? 8000, resolve));
  return http;
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const path = process.env.ORDER_CHASER_STATE ?? ".state/lines.json";
  const state = readLines(path);
  startServer({
    token: process.env.ORDER_CHASER_TOKEN ?? "",
    getLines: () => readLines(path).lines,
    recorded: state.recorded,
    port: Number(process.env.PORT ?? 8000),
  })
    .then((s) => console.log(`order-chaser MCP server on port ${(s.address() as { port: number }).port} — read-only, sign-in required`))
    .catch((e: Error) => { console.error(e.message); process.exit(1); });
}
