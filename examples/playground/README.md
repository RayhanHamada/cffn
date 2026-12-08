# @cffn/cffn playground

A minimal Worker that demonstrates `@cffn/cffn` end to end:

- `src/counter.ts` defines a Durable Object with plain methods, per-instance `vars`, `init`, `alarm`, `fetch`, and hibernatable WebSocket handlers, built with `@cffn/cffn`.
- `src/bare.ts` is the same object written by hand as a plain `DurableObject` subclass, with no `@cffn/cffn`: class fields, public RPC methods, constructor `blockConcurrencyWhile`, and overridden lifecycle hooks. Compare the two files side by side.
- `src/order-workflow.ts` defines a Workflow with `defineWorkflow`: typed parameters, declared steps with retry/timeout, `run` with the native `event`/`step` arguments, and `init`/`onStart`/`onComplete`/`onError` lifecycle hooks.
- `src/index.ts` wraps the Worker default export with `handlers`, resolves a named instance with `getDoStub` for the `@cffn/cffn` object, uses `ctx.exports.BareCounter` for the bare object, and starts/inspects the workflow through `getWorkflowStub(OrderWorkflow, env.ORDER_WORKFLOW)`.
- `cloudflare.config.ts` declares the two Durable Object exports, the Workflow export, and their bindings with the `cf` CLI.
- `test/index.test.ts`, `test/bare.test.ts`, and `test/workflow.test.ts` exercise the real runtime (workerd) through `@cloudflare/vitest-plugin`.

## Run

```bash
bun install
bun run dev       # cf dev, local Worker + Durable Objects
bun run test      # vitest run inside workerd
bun run check     # vp check (format, lint, typecheck)
```

## HTTP routes

All routes accept `?name=<instance>` to pick a Durable Object by name.

`@cffn/cffn` routes use `src/counter.ts`; `/bare/*` routes use `src/bare.ts`.

| Route | Description |
| --- | --- |
| `GET /` | Reads the instance state through the typed `@cffn/cffn` stub. |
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
| `POST /workflow?orderId=demo&amount=25` | Starts an `OrderWorkflow` instance with the given id and payload. |
| `GET /workflow/demo` | Reports the status and typed output of the `demo` workflow instance. |

```bash
curl "http://localhost:5173/increment?name=demo&by=2" -X POST
curl "http://localhost:5173/?name=demo"
curl "http://localhost:5173/workflow?orderId=demo&amount=25" -X POST
curl "http://localhost:5173/workflow/demo"
```

## What to copy

`src/counter.ts` is the `@cffn/cffn` pattern: one plain object, handlers receive `ctx`, and the exported class is a real `DurableObject<Env>` subclass. `src/bare.ts` is the equivalent without the library; diff the two to see what `@cffn/cffn` removes.

`src/index.ts` shows both Durable Object client sides: `getDoStub(Counter, env.COUNTER, name)` for `@cffn/cffn`, and `ctx.exports.BareCounter.getByName(name)` for the bare class, whose RPC methods are typed straight from the class declaration.

`src/order-workflow.ts` is the Workflow pattern: `defineWorkflow<Env, Params>()({...})` pins the environment and payload once, then steps and lifecycle hooks are inferred with no annotations. Note that `run` receives the native `event` and `step` objects, so `wf.steps` is a convenience over the same `step.do(...)` calls. `src/index.ts` then reuses the class with `getWorkflowStub(OrderWorkflow, env.ORDER_WORKFLOW)`, so `create` checks `params` and `status()` returns the typed output.

`cloudflare.config.ts` shows the binding and export declarations for all three: Durable Object storage engines, the Workflow name, and the typed `env` bindings.
