# cffn playground

A minimal Worker that demonstrates `cffn` end to end:

- `src/counter.ts` defines a Durable Object with plain methods, per-instance `vars`, `init`, `alarm`, `fetch`, and hibernatable WebSocket handlers, built with `cffn`.
- `src/bare.ts` is the same object written by hand as a plain `DurableObject` subclass, with no `cffn`: class fields, public RPC methods, constructor `blockConcurrencyWhile`, and overridden lifecycle hooks. Compare the two files side by side.
- `src/index.ts` resolves a named instance with `getDoStub` for the `cffn` object and with `ctx.exports.BareCounter` for the bare object, then exposes both over HTTP.
- `cloudflare.config.ts` declares both Durable Object exports and the namespace binding with the `cf` CLI.
- `test/index.test.ts` and `test/bare.test.ts` exercise the real runtime (workerd) through `@cloudflare/vitest-plugin`.

## Run

```bash
bun install
bun run dev       # cf dev, local Worker + Durable Objects
bun run test      # vitest run inside workerd
bun run check     # vp check (format, lint, typecheck)
```

## HTTP routes

All routes accept `?name=<instance>` to pick a Durable Object by name.

`cffn` routes use `src/counter.ts`; `/bare/*` routes use `src/bare.ts`.

| Route | Description |
| --- | --- |
| `GET /` | Reads the instance state through the typed `cffn` stub. |
| `POST /increment?by=2` | Adds to the counter; the route rejects non-positive values with a 400. |
| `POST /reset` | Clears vars and stored state. |
| `POST /schedule?delayMs=0` | Sets an alarm that resets `vars.hits`. |
| `GET /ws` with `Upgrade: websocket` | Opens a hibernatable WebSocket handled by the definition's `websocket.message`. |
| `GET /bare` | Reads the bare object's state through the native class RPC stub. |
| `POST /bare/increment?by=2` | Same as `/increment`, via a public class method. |
| `POST /bare/reset` | Same as `/reset`, via a public class method. |
| `POST /bare/schedule?delayMs=0` | Same as `/schedule`, via the class `alarm()` override. |
| `GET /bare/fetch` | Calls the class `fetch()` handler directly. |
| `GET /bare/ws` with `Upgrade: websocket` | Opens a hibernatable WebSocket handled by `webSocketMessage`. |

```bash
curl "http://localhost:5173/increment?name=demo&by=2" -X POST
curl "http://localhost:5173/?name=demo"
```

## What to copy

`src/counter.ts` is the `cffn` pattern: one plain object, handlers receive `doCtx`, and the exported class is a real `DurableObject<Env>` subclass. `src/bare.ts` is the equivalent without the library; diff the two to see what `cffn` removes.

`src/index.ts` shows both client sides: `getDoStub(Counter, env.COUNTER, name)` for `cffn`, and `ctx.exports.BareCounter.getByName(name)` for the bare class, whose RPC methods are typed straight from the class declaration. `cloudflare.config.ts` shows the binding and export declarations.
