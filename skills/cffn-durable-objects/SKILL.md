---
name: cffn-durable-objects
description: Define and call Cloudflare Durable Objects with cffn's defineDurableObject and getDoStub. Use when writing a Durable Object definition, exposing RPC methods, managing `vars` versus `doCtx.storage`, adding init/alarm/fetch/WebSocket lifecycle handlers, typing an `Env`, or resolving a typed stub from a binding.
license: MIT
compatibility: Requires the cffn package and a Workers project with `cloudflare:workers` types; compatibility date 2024-04-03 or later for RPC.
metadata:
  author: RayhanHamada
  version: "0.1.0"
---

# cffn Durable Objects

`defineDurableObject` compiles a plain definition into a real `DurableObject<Env>` subclass. Handlers receive a `doCtx` first argument; callers never pass it. `getDoStub` exposes each method on the client with `doCtx` removed and the result awaited.

## Definition shape

```ts
import { defineDurableObject } from "cffn";

export const Counter = defineDurableObject({
    vars: { hits: 0 },
    init: async (doCtx) => {
        doCtx.vars.hits = (await doCtx.storage.get<number>("hits")) ?? 0;
    },
    methods: {
        async increment(doCtx, by: number) {
            doCtx.vars.hits += by;
            await doCtx.storage.put("hits", doCtx.vars.hits);
            return doCtx.vars.hits;
        },
        state: (doCtx) => ({ hits: doCtx.vars.hits, id: doCtx.id.toString() }),
    },
});
```

Fields: `methods` every handler is `(doCtx, ...args) => Result | Promise<Result>`; `vars` per-instance state; `init`/`setup` run inside `ctx.blockConcurrencyWhile` (`init` wins); `alarm`, `fetch`, `connect`, and `websocket: { message, close, error }` for lifecycle events. Export the class value itself — `export { Counter }` — because wrappers live on the prototype.

## `doCtx`

```ts
interface DoContext<Env, Vars> {
    readonly ctx: DurableObjectState; // acceptWebSocket, waitUntil, storage alarms
    readonly env: Env;
    readonly id: DurableObjectId;
    readonly storage: DurableObjectStorage;
    readonly vars: Vars;
}
```

## `vars` versus `storage`

`vars` is per active instance. It is cloned from a plain value (via `structuredClone`) or built by a factory `(ctx, env) => Vars` on every construction, and it is lost on eviction and hibernation. `doCtx.storage` is durable.

- Plain value: must be structured-cloneable. A value that is not fails at definition time with a message pointing at the factory form.
- Factory: use it for functions, `WeakMap`, class instances, or state that depends on `env`. Annotate the `env` parameter and the return type so `Env`/`Vars` are inferred everywhere.
- A bare function is always read as a factory. To store a function inside `vars`, return it from a factory: `vars: () => ({ log: ... })`.
- `init` runs on every construction, including wake-ups, so keep it short and idempotent. Never await an event that needs the same object inside `init` — construction deadlocks.

Environment typing: `Env` defaults to `Cloudflare.Env` (what `cf workers types` generates). For a hand-written environment, annotate one context — `init: (doCtx: DoContext<MyEnv, MyVars>) => ...` — or annotate both the `env` parameter and the return type of a `vars` factory. Passing only `<MyEnv>` as a type argument degrades `vars` to `undefined`; do not do it.

## RPC rules

- Arguments and results must be structured-cloneable. `DoSerializable<T>` is exported as the alias for the Workers constraint.
- Reserved method names throw at definition time: `fetch`, `connect`, `alarm`, `webSocketMessage`, `webSocketClose`, `webSocketError`, `dup`, `constructor`, plus `id`, `name`, and `then`. Use the definition-level fields for lifecycle events.
- Stub methods return `Promise<Awaited<Result>>`.

## Typed stubs

```ts
import { getDoStub } from "cffn";

const counter = getDoStub(Counter, env.COUNTER, "global");
await counter.increment(1);

const byId = getDoStub(Counter, env.COUNTER, { idFromString: "..." });
const fresh = getDoStub(Counter, env.COUNTER, { newUniqueId: {} });
```

Target forms: `string` → `idFromName`; `DurableObjectId` → used as-is; `{ newUniqueId }` and `{ idFromString }` → allocated/parsed. The class-first overload types methods even when the binding is unparameterized. `{ newUniqueId: {} }` creates a new object every call — persist `stub.id` to find it again.

## Lifecycle handlers

Alarm runs only after `doCtx.storage.setAlarm(...)`; it must tolerate retries and may receive `undefined` info on old compatibility dates.

```ts
alarm: async (doCtx, info) => {
    await doCtx.storage.put("lastAlarmAt", info?.scheduledTime ?? Date.now());
},
```

`fetch` receives the calls made through `stub.fetch(...)`. For hibernatable sockets, accept on the state and store per-socket state in attachments or storage, since `vars` does not survive hibernation:

```ts
fetch: (doCtx, request) => {
    if (request.headers.get("Upgrade") !== "websocket") {
        return Response.json({ url: request.url });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    doCtx.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
},
websocket: {
    message: (_doCtx, ws, message) => {
        ws.send(`echo:${String(message)}`);
    },
},
```

Before compatibility date `2026-04-07`, call `ws.close(code, reason)` yourself in `close`; newer dates reply automatically. `connect` is a public-beta raw TCP handler; keep its promise pending while the connection is used.

## Worker wiring

Export the class and declare the binding. With the `cf` CLI:

```ts
// cloudflare.config.ts
exports: { Counter: exports.durableObject({ storage: "sqlite" }) },
env: {
    COUNTER: bindings.durableObject({ worker: "my-worker", exportName: "Counter" }),
},
```

`exportName` must match the exported class name; `worker` is the Worker that defines the class (the same name for a self-binding). `storage: "sqlite"` for new classes.

## Edge cases

- No shutdown hook exists. Write durable state incrementally in methods, not on eviction.
- `init` runs again after every eviction; side effects there are not exactly-once.
- Bundle boundary: `cloudflare:workers` stays external in the published package and is resolved by the Workers runtime, never by Node.
- Test locally with `createTestDoCtx`, or run real workerd tests through `@cloudflare/vitest-plugin`; see the `cffn-testing` skill.
