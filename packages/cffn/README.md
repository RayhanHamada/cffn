# cffn

A small, functional API over Cloudflare Durable Objects.

Instead of hand-writing a `DurableObject` subclass, describe the object as a plain definition:

```ts
import { defineDurableObject } from "cffn";

export const Counter = defineDurableObject({
    vars: { hits: 0 },
    methods: {
        increment(doCtx, by: number) {
            doCtx.vars.hits += by;
            return doCtx.vars.hits;
        },
    },
});
```

`Counter` is a real `DurableObject<Env>` subclass, so it works directly at the Workers binding boundary. Typed stubs, lifecycle hooks, and a lightweight test harness come from the same definition.

## Install

```bash
npm install cffn
```

The package uses `DurableObject` from `cloudflare:workers`. Workers projects must include the Workers runtime types:

```json
{
    "compilerOptions": {
        "types": ["@cloudflare/workers-types"]
    }
}
```

Use a compatibility date on or after `2024-04-03` to enable JavaScript-native RPC.

## Complete example

```ts
// src/counter.ts
import { defineDurableObject, type DoContext } from "cffn";

export interface Env {
    readonly COUNTER: DurableObjectNamespace;
    readonly GREETING: string;
}

interface CounterVars {
    hits: number;
}

export const Counter = defineDurableObject({
    // Per active instance: cloned for each new instance, lost on
    // eviction/hibernation. A factory `(ctx, env) => Vars` is also accepted
    // for non-cloneable state.
    vars: { hits: 0 } satisfies CounterVars,

    // Runs once inside ctx.blockConcurrencyWhile(...) per construction.
    // Annotating the context pins Env and Vars for every other handler.
    init: (doCtx: DoContext<Env, CounterVars>) => {
        doCtx.vars.hits = 0;
    },

    methods: {
        increment(doCtx, by: number) {
            doCtx.vars.hits += by;
            return doCtx.vars.hits;
        },

        async describe(doCtx) {
            const stored = await doCtx.storage.get<number>("persisted-hits");

            return {
                greeting: doCtx.env.GREETING,
                hits: doCtx.vars.hits,
                persistedHits: stored ?? 0,
                id: doCtx.id.toString(),
            };
        },

        add(doCtx, a: number, b: number) {
            if (doCtx.env.GREETING.length === 0) {
                throw new Error("GREETING is not configured");
            }

            if (
                !Number.isFinite(a) ||
                !Number.isFinite(b) ||
                a < 0 ||
                b < 0
            ) {
                throw new Error("arguments must be non-negative finite numbers");
            }

            return a + b;
        },

        reset(doCtx) {
            doCtx.vars.hits = 0;
        },
    },

    alarm: async (doCtx, info) => {
        await doCtx.storage.put("last-alarm", info?.scheduledTime ?? 0);
    },

    fetch: (doCtx, request) => {
        return new Response(
            `hello from ${doCtx.id.toString()}: ${request.url}`
        );
    },

    websocket: {
        message: (doCtx, ws, message) => {
            ws.send(`echo:${String(message)}`);
            doCtx.vars.hits += 1;
        },
        close: (_doCtx, _ws, code) => {
            console.log("socket closed", code);
        },
        error: (_doCtx, _ws, error) => {
            console.error("socket error", error);
        },
    },
});
```

Export the object and create a stub from a Worker:

```ts
// src/index.ts
import { getDoStub } from "cffn";

import { Counter, type Env } from "./counter.ts";

export { Counter };

export default {
    async fetch(request: Request, env: Env) {
        const counter = getDoStub(Counter, env.COUNTER, "global");
        const hits = await counter.increment(1);
        const description = await counter.describe();

        return Response.json({ hits, description });
    },
};
```

### Cloudflare CLI (`cf`) configuration

This project uses Cloudflare's `cf` CLI. Configuration lives in a typed `cloudflare.config.ts` that declares the Worker, its Durable Object export, and the namespace binding:

```ts
// cloudflare.config.ts
import { bindings, defineConfig, exports } from "cf/config";

import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
    worker: {
        name: "counter-worker",
        entrypoint,
        compatibilityDate: "2026-12-07",
        exports: {
            Counter: exports.durableObject({ storage: "sqlite" }),
        },
        env: {
            COUNTER: bindings.durableObject({
                worker: "counter-worker",
                exportName: "Counter",
            }),
        },
    },
});
```

`entrypoint` is the module namespace, imported with the `cf-worker` attribute, so `cf` sees the exported `Counter` class. A plain path such as `entrypoint: "./src/index.ts"` also works, but then the module's exports are not checked against `worker.exports`.

```bash
cf dev          # local development
cf build        # production build
cf deploy       # build and deploy
cf workers types  # generate .cloudflare/types/index.d.ts
```

`exportName` must match the exported class name from the Worker module. `worker` is the name of the Worker that defines the class; use the same name here for a self-binding. Under `worker.exports`, `exports.durableObject()` declares the class once with its storage engine. `storage: "sqlite"` is recommended for new classes; classes that already exist keep their engine (`"sqlite"` or `"legacy-kv"`).

`cf workers types` (and the Cloudflare Vite plugin during `cf dev`/`cf build`) writes binding types to `.cloudflare/types/index.d.ts`. Prefer those generated types over a hand-written `Env`, and include the directory in `tsconfig.json`:

```json
{
    "include": ["src", "cloudflare.config.ts", ".cloudflare/types"]
}
```

Other details:

- `cf` supports Node.js only for loading `cloudflare.config.ts`; it fails under Bun.
- `cf dev`, `cf build`, and `cf deploy` default to `development` and `production` modes when the Vite bundler is detected; pass `--mode <NAME>` for other modes.
- `cf deploy --dry-run` prints the bindings it would upload without contacting the API, which is a quick way to confirm the namespace binding resolves.
- Migrating an existing project: run `cf migrate`, then resolve its Durable Object follow-ups by declaring each live class under `worker.exports`. Do not copy a migration history that has already been applied.

## API

### `defineDurableObject(definition)`

Takes the definition directly. `Env` defaults to `Cloudflare.Env`, so generated Worker binding types flow into every handler without a type argument. To use a hand-written environment type, annotate a handler context, for example `init: (doCtx: DoContext<MyEnv, MyVars>) => ...`, or annotate both the `env` parameter and the return type of a `vars` factory (`vars: (_ctx, env: MyEnv): MyVars => ...`). Do not pass only `<MyEnv>` as a type argument: TypeScript fills the remaining generics with their defaults, so `vars` degrades to `undefined` in handlers. The definition supports:

| Field | Description |
| --- | --- |
| `methods` | Map of RPC handlers `(doCtx, ...args) => result`. |
| `vars` | Per-instance state: a plain value (cloned per instance) or a `(ctx, env) => Vars` factory. |
| `init` / `setup` | Runs inside `ctx.blockConcurrencyWhile(...)` before any event. `setup` is an alias; `init` wins. |
| `alarm` | `(doCtx, alarmInfo?) => void \| Promise<void>`. |
| `fetch` | `(doCtx, request) => Response \| Promise<Response>`. |
| `connect` | `(doCtx, socket) => void \| Promise<void>` for inbound raw TCP (`stub.connect(...)`, public beta). |
| `websocket` | Hibernation handlers: `message`, `close`, `error`. |

Every handler receives a `doCtx`:

```ts
interface DoContext<Env, Vars> {
    readonly ctx: DurableObjectState;
    readonly env: Env;
    readonly id: DurableObjectId;
    readonly storage: DurableObjectStorage;
    readonly vars: Vars;
}
```

The generated instance exposes each method as `(...args) => Promise<Awaited<Result>>`. The `doCtx` argument is injected; RPC callers never pass it.

#### `vars`: value or factory

A plain value is deep-cloned with `structuredClone` for every instance, so instances in the same isolate never share mutating state:

```ts
const Counter = defineDurableObject({
    vars: { hits: 0, recent: [] as number[] },
    methods: {
        hit(doCtx) {
            doCtx.vars.recent.push(++doCtx.vars.hits);
            return doCtx.vars.hits;
        },
    },
});
```

Use the factory form when state needs non-cloneable values (functions, `WeakMap`, class instances) or depends on `env`. Annotate both the `env` parameter and the return type so `Env` and `Vars` are inferred for every handler:

```ts
interface SessionVars {
    id: string;
    greeting: string;
    cache: WeakMap<object, string>;
    log: (line: string) => void;
}

const Session = defineDurableObject({
    vars: (ctx, env: { readonly GREETING: string }): SessionVars => ({
        id: ctx.id.toString(),
        greeting: env.GREETING,
        cache: new WeakMap<object, string>(),
        log: (line) => console.log(line),
    }),
    methods: {
        greeting: (doCtx) => doCtx.vars.greeting,
    },
});
```

A value that cannot be structured-cloned fails at definition time with a message pointing at the factory form. Because a function is always read as a factory, wrap a function you want stored in vars in a factory that returns it: `vars: () => ({ log: (line: string) => console.log(line) })`.

Both forms reset when the instance is evicted or hibernates; persist durable state in `doCtx.storage`.

### `getDoStub`

```ts
const stub = getDoStub(Counter, env.COUNTER, "global"); // idFromName("global")
const byId = getDoStub(Counter, env.COUNTER, env.COUNTER.newUniqueId());
const unique = getDoStub(Counter, env.COUNTER, { newUniqueId: {} });
const parsed = getDoStub(Counter, env.COUNTER, {
    idFromString: "550e8400-e29b-41d4-a716-446655440000",
});
```

A string target is a name resolved with `idFromName`. Pass a `DurableObjectId` to use an existing ID, or the object forms to call `newUniqueId` / `idFromString` for you. The class-first overload gives typed methods even when the binding is unparameterized. A namespace already typed as `DurableObjectNamespace<InstanceType<typeof Counter>>` also works:

```ts
const typed = getDoStub(
    env.COUNTER as DurableObjectNamespace<InstanceType<typeof Counter>>,
    "global"
);
```

Stub methods return `Promise<Awaited<Result>>`. Reserved lifecycle methods (`alarm`, `webSocket*`, `fetch`, `connect`) are not exposed as RPC methods. The `newUniqueId` form creates a fresh object on every call; persist `stub.id` if you need to find it again.

### `createTestDoCtx`

Unit-test a definition without a Workers runtime server:

```ts
import { createTestDoCtx } from "cffn";
import { expect, it } from "vitest";

import { Counter } from "./counter.ts";

it("increments in vars", async () => {
    const test = createTestDoCtx(Counter, {
        env: { COUNTER: {} as DurableObjectNamespace, GREETING: "hello" },
    });

    await expect(test.call("increment", 2)).resolves.toBe(2);
    expect(test.vars.hits).toBe(2);

    await test.alarm({ isRetry: false, retryCount: 0, scheduledTime: 123 });

    const response = await test.fetch(new Request("https://example.com"));
    expect(await response.text()).toContain("hello from");
});
```

In a plain Node Vitest process, alias `cloudflare:workers` to a minimal constructor shim, because importing the compiled class also imports the Workers base class:

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        alias: {
            "cloudflare:workers": "./test/cloudflare-workers-shim.ts",
        },
    },
});
```

```ts
// test/cloudflare-workers-shim.ts
export class DurableObject<Env = unknown> {
    protected ctx: DurableObjectState;
    protected env: Env;

    constructor(ctx: DurableObjectState, env: Env) {
        this.ctx = ctx;
        this.env = env;
    }
}
```

Projects using `@cloudflare/vitest-pool-workers` resolve `cloudflare:workers` natively and do not need the alias.

The harness exposes:

- `doCtx`, `ctx`, `env`, `vars`
- `ready` (resolves after `init`)
- `call(name, ...args)` with the same argument/result typing as the definition
- `alarm(info?)`, `fetch(request)`, `connect(socket)`
- `websocket.message/close/error`

It includes an in-memory key/value `storage` implementation and a mock `blockConcurrencyWhile`. SQL, sync KV, bookmarks, facets, and real WebSockets are not implemented; supply `options.state` if a test needs a different state surface.

## Runtime edge cases

- **Hibernation and eviction.** `vars` is per active instance and is lost when the object is evicted or hibernates. Persist durable state in `doCtx.storage`. `init` runs again on construction, so it must be idempotent. Cloudflare provides no shutdown hook: write state incrementally instead of flushing on eviction.
- **Concurrency blocking.** `init` runs inside `ctx.blockConcurrencyWhile(...)`. Do not await an event that requires this same object (for example, an RPC to itself), or construction deadlocks. Keep initialization short.
- **Alarms.** The handler only runs after `ctx.storage.setAlarm(...)`. `alarmInfo` may be `undefined` under older compatibility dates, and retries invoke the handler again.
- **Raw TCP.** `connect` is a public beta lifecycle handler. Keep the returned promise pending while the connection is in use: the runtime closes the inbound socket when it settles. Use `stub.connect(address, options)` from the caller side.
- **WebSockets.** Call `doCtx.ctx.acceptWebSocket(ws)` to enable hibernation handlers. Sockets survive hibernation, but `vars` does not. Use `ws.serializeAttachment(...)` or storage for state that must survive. On compatibility dates before `2026-04-07`, call `ws.close(code, reason)` inside `webSocketClose`; newer dates auto-reply to the close frame.
- **RPC serialization.** Arguments and results must be structured-cloneable: primitives, plain objects, arrays, `Map`, `Set`, `Date`, `Error`, typed arrays, `Request`, `Response`, `Headers`, and streams. Functions, DOM nodes, and other host objects cannot cross. Validate untrusted input inside the handler; `DoSerializable<T>` is exported as an alias for the Workers serializable check.
- **Reserved names.** `fetch`, `connect`, `alarm`, `webSocketMessage`, `webSocketClose`, `webSocketError`, `dup`, `constructor`, `then`, and the stub properties `id` and `name` cannot be RPC method names. Use the definition-level `fetch`, `connect`, `alarm`, and `websocket` fields instead.
- **Stub shape.** Wrappers are prototype methods on the compiled class. Export the class itself; do not re-wrap it or copy methods off the prototype.
- **Build output.** `cloudflare:workers` stays external in the published bundle and is resolved by the Workers runtime, not by Node.
