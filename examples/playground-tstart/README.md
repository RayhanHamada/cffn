# cffn on TanStack Start

One page demonstrating the three cffn pieces inside a TanStack Start app:

- `src/do.server.ts` defines a Durable Object (`Counter`) and a three-step Workflow (`OrderWorkflow`). It also replays the Workflow's event history with `instance.subscribe()` for the log panel.
- `src/functions.ts` exposes the state and Workflow snapshot (status, output, and logs) through typed server functions.
- `src/server.ts` types the Worker entry with `handlers` and exports the Durable Object and Workflow classes.
- `src/queries.ts` configures TanStack Query: the loader prefetches the counter, mutations update the cache optimistically, and the order query polls while the Workflow runs.
- `src/routes/index.tsx` renders the page with Tailwind CSS v4: status badges, receipt output, and a terminal-style log of workflow events.

## Run

```bash
bun install
bun run dev
```

Open the local URL, increment the counter, and start an order. The status and event log update automatically while the Workflow runs.

## Test

```bash
bun run test
```
