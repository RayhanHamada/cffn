---
name: cffn-durable-objects
description: Define and call Cloudflare Durable Objects with cffn's defineDurableObject and its static `stub`. Use when writing a Durable Object definition, exposing RPC methods, managing `vars` versus `ctx.storage`, adding init/alarm/fetch/WebSocket lifecycle handlers, typing an `Env`, or resolving a typed stub from a binding.
license: MIT
compatibility: Requires the @cffn/cffn package and a Workers project with `cloudflare:workers` types; compatibility date 2024-04-03 or later for RPC.
metadata:
  author: RayhanHamada
  version: "0.2.0"
---

# cffn Durable Objects

`defineDurableObject` compiles a plain definition into a real `DurableObject<Env>` subclass. Handlers receive a `ctx` first argument; callers never pass it. `Counter.stub` exposes each method on the client with `ctx` removed and the result awaited.

## Definition shape

```ts
import { defineDurableObject } from "@cffn/cffn";

export const Counter = defineDurableObject({
    vars: { hits: 0 },
    init: async (ctx) => {
        ctx.vars.hits = (await ctx.storage.get<number>("hits")) ?? 0;
    },
    methods: {
        async increment(ctx, by: number) {
            ctx.vars.hits += by;
            await ctx.storage.put("hits", ctx.vars.hits);
            return ctx.vars.hits;
        },
        state: (ctx) => ({ hits: ctx.vars.hits, id: ctx.id.toString() }),
    },
});
```

Fields: `methods` every handler is `(ctx, ...args) => Result | Promise<Result>`; `vars` per-instance state; `init`/`setup` run inside `DurableObjectState.blockConcurrencyWhile` (`init` wins); `alarm`, `fetch`, `connect`, and `websocket: { message, close, error }` for lifecycle events. Export the class value itself — `export { Counter }` — because wrappers live on the prototype.

## `ctx` is a `DoContext`

Every handler receives `ctx`: the current Durable Object's context. It is **not** the Workers `ExecutionContext` a Worker entrypoint receives. The raw Cloudflare state sits at `ctx.state`.

```ts
interface DoContext<Env, Vars> {
    readonly state: DurableObjectState; // acceptWebSocket, waitUntil, storage alarms
    readonly env: Env;
    readonly id: DurableObjectId;
    readonly storage: DurableObjectStorage;
    readonly vars: Vars;
}
```

So hibernation is `ctx.state.acceptWebSocket(server)`, and the transactional storage handle is `ctx.storage`. Declaration files that already say `ctx.blockConcurrencyWhile(...)` are wrong: that method is on `DurableObjectState`, reached as `ctx.state.blockConcurrencyWhile(...)`.

## `vars` versus `storage`

`vars` is per active instance. It is cloned from a plain value (via `structuredClone`) or built by a factory `(state, env) => Vars` on every construction, and it is lost on eviction and hibernation. `ctx.storage` is durable.

- Plain value: must be structured-cloneable. A value that is not fails at definition time with a message pointing at the factory form.
- Factory: the first parameter is the `DurableObjectState` (called `state`, not `ctx`, to avoid colliding with the handler argument). Use it for functions, `WeakMap`, class instances, or state that depends on `env`. Annotate the `env` parameter and the return type so `Env`/`Vars` are inferred everywhere.
- A bare function is always read as a factory. To store a function inside `vars`, return it from a factory: `vars: () => ({ log: ... })`.
- `init` runs on every construction, including wake-ups, so keep it short and idempotent. Never await an event that needs the same object inside `init` — construction deadlocks.

```ts
interface SessionVars {
    id: string;
    greeting: string;
    cache: WeakMap<object, string>;
}

const Session = defineDurableObject({
    vars: (state, env: { readonly GREETING: string }): SessionVars => ({
        id: state.id.toString(),
        greeting: env.GREETING,
        cache: new WeakMap<object, string>(),
    }),
    methods: {
        greeting: (ctx) => ctx.vars.greeting,
    },
});
```

Environment typing: `Env` defaults to `Cloudflare.Env` (what `cf workers types` generates). For a hand-written environment, annotate one handler context — `init: (ctx: DoContext<MyEnv, MyVars>) => ...` — or annotate both the `env` parameter and the return type of a `vars` factory. Passing only `<MyEnv>` as a type argument degrades `vars` to `undefined`; do not do it.

## RPC rules

- Arguments and results must be structured-cloneable. `DoSerializable<T>` is exported as the alias for the Workers constraint.
- Reserved method names throw at definition time: `fetch`, `connect`, `alarm`, `webSocketMessage`, `webSocketClose`, `webSocketError`, `dup`, `constructor`, plus `id`, `name`, and `then`. Use the definition-level fields for lifecycle events.
- Stub methods return `Promise<Awaited<Result>>`.

## Typed stubs

```ts
import { Counter } from "./counter.ts";

const counter = Counter.stub(env.COUNTER, "global");
await counter.increment(1);

const byId = Counter.stub(env.COUNTER, { idFromString: "..." });
const fresh = Counter.stub(env.COUNTER, { newUniqueId: {} });
```

Target forms: `string` → `idFromName`; `DurableObjectId` → used as-is; `{ newUniqueId }` and `{ idFromString }` → allocated/parsed. The static types your methods even when the binding is unparameterized; `getDoStub(namespace, target)` takes the same arguments for a namespace already typed as `DurableObjectNamespace<Instance>`, such as `ctx.exports.Counter`. `{ newUniqueId: {} }` creates a new object every call — persist `stub.id` to find it again.

## Lifecycle handlers

Alarm runs only after `ctx.storage.setAlarm(...)`; it must tolerate retries and may receive `undefined` info on old compatibility dates.

```ts
alarm: async (ctx, info) => {
    await ctx.storage.put("lastAlarmAt", info?.scheduledTime ?? Date.now());
},
```

`fetch` receives the calls made through `stub.fetch(...)`. For hibernatable sockets, accept on the state and store per-socket state in attachments or storage, since `vars` does not survive hibernation:

```ts
fetch: (ctx, request) => {
    if (request.headers.get("Upgrade") !== "websocket") {
        return Response.json({ url: request.url });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    ctx.state.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
},
websocket: {
    message: (ctx, ws, message) => {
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
