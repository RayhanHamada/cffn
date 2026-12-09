# cffn on TanStack Start

One page demonstrating the three cffn pieces inside a TanStack Start app:

- `src/do.server.ts` defines a Durable Object (`Counter`) and a Workflow (`OrderWorkflow`).
- `src/functions.ts` exposes them through typed server functions.
- `src/server.ts` types the Worker entry with `handlers` and exports the Durable Object and Workflow classes.
- `src/queries.ts` configures TanStack Query: the loader prefetches the counter, mutations update the cache optimistically, and the order query polls while the Workflow runs.

## Run

```bash
bun install
bun run dev
```

Open the local URL, increment the counter, and start an order.

## Test

```bash
bun run test
```
