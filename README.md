# order-chaser-agent

An agent that chases late production orders with suppliers, built in the shape a production one has: it reads an
inbox of emails, works out what each reply says, sends one grouped follow-up a day inside business hours, keeps a
decision log of everything it decided, and writes a morning report as a diff against yesterday — new dates, still
waiting, slipped again. It also serves a read-only MCP tool for a caller who signs in.

The rule it is built around is the one that matters in this kind of agent: **it may read a reply, it may not
improve one.** A date the supplier wrote down is recorded with the sentence it came from. A date the model only
inferred is not a fact — the line is flagged for a person, with the thing that is missing named. A reply that
names no line is flagged, not attached to a line. An empty state is reported as "nothing recorded yet", not as
"nothing is late".

## What is real and what is not

All brands, customers, orders and emails here are fictional (`fixtures/inbox/`, five `.eml` files). There are no
client names and no real domains. Nothing sends an email, and nothing calls a model in the tests.

## Run it

```sh
cp .env.example .env        # the model key; nothing in the repo holds a key
node src/run.ts             # one day: read, parse, decide, log, report
ORDER_CHASER_NOW=2026-12-04T09:30:00Z node src/run.ts
node src/serve.ts           # the read-only MCP server, sign-in required
```

Business hours, the timezone offset, the inbox path and the state files are configuration (`.env.example`). The day
is the business's day, not UTC's.

## Tests

```sh
npm test
```

34 tests. The core (inbox, parsing, lateness, follow-up, decision log, report, model client) is dependency-free:
its 25 tests run on a clean clone with no install, on Node 22.6+ where TypeScript type stripping is built in. The
9 MCP tests need the SDK — with it they run, without it they skip and say why (`run npm ci, then npm test`), so
`npm test` on a machine that has installed nothing passes on the core instead of failing.

```sh
npm ci
npm test              # 25 core + 9 MCP
npm run test:mcp      # the MCP tests on their own
npm run typecheck
```

## The shape

- `src/inbox.ts` — reads the fixture inbox. Brand and customer come from the addresses the email was between; the
  line id and the agreed date come from the text.
- `src/reply-parse.ts` — a ship date and a reason per line. A stated date is recorded; an inferred one is flagged;
  a reason is the model's answer or the supplier's clause quoted, never a paraphrase.
- `src/lateness.ts` — one definition of late, used by the follow-up, the report and the MCP tool.
- `src/followup.ts` — one grouped message per brand per day, inside the hours. "Already sent today" is read from the
  decision log. The message asks for a date; it never restates one.
- `src/decision-log.ts` — every decision, including the decision to send nothing, with what it was based on.
- `src/morning-report.ts` — the diff against yesterday: new dates, still waiting, slipped again, needs a person. A
  date pulled forward is a change, not a slip.
- `src/model.ts` — the injected model client. A failed call throws, which the parser turns into a flag for a person.
- `src/mcp-server.ts` / `src/serve.ts` — one tool, `which_orders_are_late`, read-only, answered only for a signed-in
  caller (a bearer token), by brand or by customer. The protocol comes from the official MCP SDK; `npm ci` is needed
  for this part.
- `src/state.ts` — what a run leaves behind so the next morning can diff against it.

Everything that varies is passed in: the inbox directory, the clock, the business hours, the model client, the log.
That is what makes a whole day testable with a stub.

## Left out, on purpose

- No mailbox connection and no sending: the follow-up text is produced, not delivered. Add a transport and it is the
  same decision path.
- No scheduler, no retries or backoff on the model call, no key handling beyond reading the environment.
- Business hours are minutes-of-day with a UTC offset — no daylight saving, no per-supplier hours.
- The state is a JSON file, not a database; the decision log is JSONL.
- No web UI.

## Connecting to the MCP server

```sh
ORDER_CHASER_TOKEN=your-token node src/serve.ts
```

A client that does not sign in gets `401`, not an answer. A signed-in client sees one tool:

```
which_orders_are_late { brand | customer, asOf }
```

It answers with the lines that are late and, where the agent could not read a reply, the line is shown as needing a
person. It also names what it left out and why, so a caller is not misled by a shorter answer than the data supports.

License: MIT.
