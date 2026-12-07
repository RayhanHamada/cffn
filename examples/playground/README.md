# cffn playground

A minimal Worker that demonstrates `cffn` end to end:

- `src/counter.ts` defines a Durable Object with plain methods, per-instance `memory`, `init`, `alarm`, `fetch`, and hibernatable WebSocket handlers.
- `src/index.ts` resolves a named instance with `getDoStub` and exposes it over HTTP.
- `cloudflare.config.ts` declares the Durable Object export and its namespace binding with the `cf` CLI.
- `test/index.test.ts` exercises the real runtime (workerd) through `@cloudflare/vitest-plugin`.

## Run

```bash
bun install
bun run dev       # cf dev, local Worker + Durable Objects
bun run test      # vitest run inside workerd
bun run check     # vp check (format, lint, typecheck)
```

## HTTP routes

All routes accept `?name=<instance>` to pick a Durable Object by name.

| Route | Description |
| --- | --- |
| `GET /` | Reads the instance state through the typed stub. |
| `POST /increment?by=2` | Adds to the counter; the route rejects non-positive values with a 400. |
| `POST /reset` | Clears memory and stored state. |
| `POST /schedule?delayMs=0` | Sets an alarm that resets in-memory hits. |
| `GET /ws` with `Upgrade: websocket` | Opens a hibernatable WebSocket handled by the definition's `websocket.message`. |

```bash
curl "http://localhost:5173/increment?name=demo&by=2" -X POST
curl "http://localhost:5173/?name=demo"
```

## What to copy

The definition in `src/counter.ts` is the pattern: one plain object, handlers receive `doCtx`, and the exported class is a real `DurableObject<Env>` subclass. `src/index.ts` shows the typed client side; `cloudflare.config.ts` shows the binding and export declarations.
