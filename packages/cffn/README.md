# cffn

A small, functional API over Cloudflare Durable Objects.

Instead of hand-writing a `DurableObject` subclass, describe the object as a plain definition:

```ts
import { defineDurableObject } from "cffn";

export const Counter = defineDurableObject<Env>()({
    memory: { hits: 0 },
    methods: {
        increment(doCtx, by: number) {
            doCtx.memory.hits += by;
            return doCtx.memory.hits;
        },
    },
});
```

`Counter` is a real `DurableObject<Env>` subclass, so it works directly at the Workers binding boundary. Typed stubs, middleware, validation, lifecycle hooks, and a lightweight test harness come from the same definition.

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
import {
    defineDurableObject,
    rpc,
    withMiddleware,
    withSchema,
    type DoContext,
} from "cffn";

export interface Env {
    readonly COUNTER: DurableObjectNamespace;
    readonly GREETING: string;
}

interface CounterMemory {
    hits: number;
}

const requireGreeting = withMiddleware<DoContext<Env, CounterMemory>>(
    async (doCtx, _args, next) => {
        if (doCtx.env.GREETING.length === 0) {
            throw new Error("GREETING is not configured");
        }

        return await next();
    }
);

const parseAddArgs = withSchema((args) => {
    const [a, b] = args;

    if (
        typeof a !== "number" ||
        typeof b !== "number" ||
        !Number.isFinite(a) ||
        !Number.isFinite(b) ||
        a < 0 ||
        b < 0
    ) {
        throw new Error("arguments must be non-negative finite numbers");
    }

    return [a, b];
});

export const Counter = defineDurableObject<Env>()({
    // Per active instance: cloned for each new instance, lost on
    // eviction/hibernation. A factory `(ctx, env) => Memory` is also accepted
    // for non-cloneable state.
    memory: { hits: 0 } satisfies CounterMemory,

    // Runs once inside ctx.blockConcurrencyWhile(...) per construction.
    init: (doCtx) => {
        doCtx.memory.hits = 0;
    },

    methods: {
        increment(doCtx, by: number) {
            doCtx.memory.hits += by;
            return doCtx.memory.hits;
        },

        async describe(doCtx) {
            const stored = await doCtx.storage.get<number>("persisted-hits");

            return {
                greeting: doCtx.env.GREETING,
                hits: doCtx.memory.hits,
                persistedHits: stored ?? 0,
                id: doCtx.id.toString(),
            };
        },

        // Wrapped form: middleware and validation can compose here.
        add: rpc(
            (doCtx: DoContext<Env, CounterMemory>, a: number, b: number) =>
                a + b,
            requireGreeting,
            parseAddArgs
        ),

        // Plain handlers keep contextual typing for doCtx.
        reset(doCtx) {
            doCtx.memory.hits = 0;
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
            doCtx.memory.hits += 1;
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

### `defineDurableObject<Env>()`

Returns a builder. `defineDurableObject({...})` is also accepted as a direct form that uses `Cloudflare.Env` and infers memory and methods. The definition supports:

| Field | Description |
| --- | --- |
| `methods` | Map of RPC handlers `(doCtx, ...args) => result`, or a factory `(rpc) => ({...})`. |
| `memory` | Per-instance in-memory state: a plain value (cloned per instance) or a `(ctx, env) => Memory` factory. |
| `init` / `setup` | Runs inside `ctx.blockConcurrencyWhile(...)` before any event. `setup` is an alias; `init` wins. |
| `alarm` | `(doCtx, alarmInfo?) => void \| Promise<void>`. |
| `fetch` | `(doCtx, request) => Response \| Promise<Response>`. |
| `websocket` | Hibernation handlers: `message`, `close`, `error`. |

Every handler receives a `doCtx`:

```ts
interface DoContext<Env, Memory> {
    readonly ctx: DurableObjectState;
    readonly env: Env;
    readonly id: DurableObjectId;
    readonly storage: DurableObjectStorage;
    readonly memory: Memory;
}
```

The generated instance exposes each method as `(...args) => Promise<Awaited<Result>>`. The `doCtx` argument is injected; RPC callers never pass it.

#### `memory`: value or factory

A plain value is deep-cloned with `structuredClone` for every instance, so instances in the same isolate never share mutating state:

```ts
const Counter = defineDurableObject<Env>()({
    memory: { hits: 0, recent: [] as number[] },
    methods: {
        hit(doCtx) {
            doCtx.memory.recent.push(++doCtx.memory.hits);
            return doCtx.memory.hits;
        },
    },
});
```

Use the factory form when state needs non-cloneable values (functions, `WeakMap`, class instances) or depends on `env`:

```ts
const Session = defineDurableObject<Env>()({
    memory: (ctx, env) => ({
        id: ctx.id.toString(),
        greeting: env.GREETING,
        cache: new WeakMap<object, string>(),
        log: (line: string) => console.log(line),
    }),
});
```

A value that cannot be structured-cloned fails at definition time with a message pointing at the factory form. Because a function is always read as a factory, wrap a function you want stored in memory in a factory that returns it: `memory: () => ({ log: (line: string) => console.log(line) })`.

Both forms reset when the instance is evicted or hibernates; persist durable state in `doCtx.storage`.

### `rpc(handler, ...enhancers)`

Wraps a handler with middleware and/or a schema. Enhancers can be passed directly or through an options object:

```ts
import { rpc, withMiddleware, withSchema, type DoContext } from "cffn";

interface ApiEnv {
    readonly API_TOKEN?: string;
    readonly GREETING: string;
}

const auth = withMiddleware<DoContext<ApiEnv, unknown>>(
    async (doCtx, _args, next) => {
        if (doCtx.env.API_TOKEN === undefined) {
            throw new Error("unauthorized");
        }

        return await next();
    }
);

const parseName = withSchema((args) => {
    const name = args[0];

    if (typeof name !== "string") {
        throw new Error("name must be a string");
    }

    return [name.trim()];
});

const methods = {
    greet: rpc(
        (doCtx: DoContext<ApiEnv, unknown>, name: string) =>
            `${doCtx.env.GREETING}, ${name}`,
        auth,
        parseName
    ),

    // Options form:
    farewell: rpc(
        (doCtx: DoContext<ApiEnv, unknown>, name: string) =>
            `bye, ${doCtx.env.GREETING}, ${name}`,
        {
            middleware: [auth],
            schema: (args) => [String(args[0])] as [string],
        }
    ),
};
```

Middleware runs outermost first. `await next()` continues the chain; calling `next(replacementArgs)` replaces the arguments seen by the rest of the chain. Middleware must return the handler's result or throw.

A schema runs before middleware when supplied through `rpc`'s `options.schema`; `withSchema(...)` validates at its position in the enhancer list. A schema can replace the argument tuple, so it is also useful for parsing query/string inputs.

For full contextual typing of `doCtx` inside wrapped handlers, use the methods factory form:

```ts
const Counter = defineDurableObject<Env>()({
    memory: { value: 0 },
    methods: (rpc) => ({
        add: rpc((doCtx, a: number, b: number) => {
            doCtx.memory.value = a + b;
            return doCtx.memory.value;
        }),
    }),
});
```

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

it("increments in memory", async () => {
    const test = createTestDoCtx(Counter, {
        env: { COUNTER: {} as DurableObjectNamespace, GREETING: "hello" },
    });

    await expect(test.call("increment", 2)).resolves.toBe(2);
    expect(test.memory.hits).toBe(2);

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

- `doCtx`, `ctx`, `env`, `memory`
- `ready` (resolves after `init`)
- `call(name, ...args)` with the same argument/result typing as the definition
- `alarm(info?)`, `fetch(request)`
- `websocket.message/close/error`

It includes an in-memory key/value `storage` implementation and a mock `blockConcurrencyWhile`. SQL, sync KV, bookmarks, facets, and real WebSockets are not implemented; supply `options.state` if a test needs a different state surface.

## Runtime edge cases

- **Hibernation and eviction.** `memory` is per active instance and is lost when the object is evicted or hibernates. Persist durable state in `doCtx.storage`. `init` runs again on construction, so it must be idempotent.
- **Concurrency blocking.** `init` runs inside `ctx.blockConcurrencyWhile(...)`. Do not await an event that requires this same object (for example, an RPC to itself), or construction deadlocks. Keep initialization short.
- **Alarms.** The handler only runs after `ctx.storage.setAlarm(...)`. `alarmInfo` may be `undefined` under older compatibility dates, and retries invoke the handler again.
- **WebSockets.** Call `doCtx.ctx.acceptWebSocket(ws)` to enable hibernation handlers. Sockets survive hibernation, but `memory` does not. Use `ws.serializeAttachment(...)` or storage for state that must survive.
- **RPC serialization.** Arguments and results must be structured-cloneable: primitives, plain objects, arrays, `Map`, `Set`, `Date`, `Error`, typed arrays, `Request`, `Response`, `Headers`, and streams. Functions, DOM nodes, and other host objects cannot cross. `DoSerializable<T>` is exported as an alias for the Workers serializable check.
- **Reserved names.** `fetch`, `connect`, `alarm`, `webSocketMessage`, `webSocketClose`, `webSocketError`, `dup`, `constructor`, `then`, and the stub properties `id` and `name` cannot be RPC method names. Use the definition-level `fetch`, `alarm`, and `websocket` fields instead.
- **Stub shape.** Wrappers are prototype methods on the compiled class. Export the class itself; do not re-wrap it or copy methods off the prototype.
- **Build output.** `cloudflare:workers` stays external in the published bundle and is resolved by the Workers runtime, not by Node.
