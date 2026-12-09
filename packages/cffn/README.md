# @cffn/cffn

A small, functional API over Cloudflare Workers, Durable Objects, and Workflows.

Instead of hand-writing a `DurableObject` subclass, describe the object as a plain definition:

```ts
import { defineDurableObject } from "@cffn/cffn";

export const Counter = defineDurableObject({
    vars: { hits: 0 },
    methods: {
        increment(ctx, by: number) {
            ctx.vars.hits += by;
            return ctx.vars.hits;
        },
    },
});
```

`Counter` is a real `DurableObject<Env>` subclass, so it works directly at the Workers binding boundary. Typed stubs, lifecycle hooks, and a lightweight test harness come from the same definition.

Workflows use the same shape: declare steps, a `run` body, and lifecycle hooks instead of extending `WorkflowEntrypoint`.

```ts
import { defineWorkflow } from "@cffn/cffn";

export const OrderWorkflow = defineWorkflow<Env, { orderId: string }>()({
    steps: {
        reserve: (_wf, orderId: string) => `reservation:${orderId}`,
    },
    async run(wf) {
        return { reservation: await wf.steps.reserve(wf.params.orderId) };
    },
});
```

## Install

```bash
npm install @cffn/cffn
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
import { defineDurableObject, type DoContext } from "@cffn/cffn";

export interface Env {
    readonly COUNTER: DurableObjectNamespace;
    readonly GREETING: string;
}

interface CounterVars {
    hits: number;
}

export const Counter = defineDurableObject({
    // Per active instance: cloned for each new instance, lost on
    // eviction/hibernation. A factory `(state, env) => Vars` is also accepted
    // for non-cloneable state.
    vars: { hits: 0 } satisfies CounterVars,

    // Runs once inside the state's blockConcurrencyWhile(...) per construction.
    // Annotating the context pins Env and Vars for every other handler.
    init: (ctx: DoContext<Env, CounterVars>) => {
        ctx.vars.hits = 0;
    },

    methods: {
        increment(ctx, by: number) {
            ctx.vars.hits += by;
            return ctx.vars.hits;
        },

        async describe(ctx) {
            const stored = await ctx.storage.get<number>("persisted-hits");

            return {
                greeting: ctx.env.GREETING,
                hits: ctx.vars.hits,
                persistedHits: stored ?? 0,
                id: ctx.id.toString(),
            };
        },

        add(ctx, a: number, b: number) {
            if (ctx.env.GREETING.length === 0) {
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

        reset(ctx) {
            ctx.vars.hits = 0;
        },
    },

    alarm: async (ctx, info) => {
        await ctx.storage.put("last-alarm", info?.scheduledTime ?? 0);
    },

    fetch: (ctx, request) => {
        return new Response(
            `hello from ${ctx.id.toString()}: ${request.url}`
        );
    },

    websocket: {
        message: (ctx, ws, message) => {
            ws.send(`echo:${String(message)}`);
            ctx.vars.hits += 1;
        },
        close: (_ctx, _ws, code) => {
            console.log("socket closed", code);
        },
        error: (_ctx, _ws, error) => {
            console.error("socket error", error);
        },
    },
});
```

Export the object and create a stub from a Worker:

```ts
// src/index.ts
import { getDoStub, handlers } from "@cffn/cffn";

import { Counter, type Env } from "./counter.ts";

export { Counter };

export default handlers({
    async fetch(_request, env: Env) {
        const counter = getDoStub(Counter, env.COUNTER, "global");
        const hits = await counter.increment(1);
        const description = await counter.describe();

        return Response.json({ hits, description });
    },
});
```

Annotating `env` pins the hand-written `Env` for every handler in the definition.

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

Takes the definition directly. `Env` defaults to `Cloudflare.Env`, so generated Worker binding types flow into every handler without a type argument. To use a hand-written environment type, annotate a handler context, for example `init: (ctx: DoContext<MyEnv, MyVars>) => ...`, or annotate both the `env` parameter and the return type of a `vars` factory (`vars: (_state, env: MyEnv): MyVars => ...`). Do not pass only `<MyEnv>` as a type argument: TypeScript fills the remaining generics with their defaults, so `vars` degrades to `undefined` in handlers. The definition supports:

| Field | Description |
| --- | --- |
| `methods` | Map of RPC handlers `(ctx, ...args) => result`, where `ctx` is the definition's `DoContext`. |
| `vars` | Per-instance state: a plain value (cloned per instance) or a `(state, env) => Vars` factory. `state` is Cloudflare's `DurableObjectState`. |
| `init` / `setup` | Runs inside `DurableObjectState.blockConcurrencyWhile(...)` before any event. `setup` is an alias; `init` wins. |
| `alarm` | `(ctx, alarmInfo?) => void \| Promise<void>`. |
| `fetch` | `(ctx, request) => Response \| Promise<Response>`. |
| `connect` | `(ctx, socket) => void \| Promise<void>` for inbound raw TCP (`stub.connect(...)`, public beta). |
| `websocket` | Hibernation handlers: `message`, `close`, `error`. |

Every handler receives `ctx`, the current Durable Object's context. This is not the Workers `ExecutionContext` that a Worker entrypoint receives as its own `ctx`; within a definition, `ctx` is always this interface, and the raw `DurableObjectState` it wraps is `ctx.ctx`.

```ts
interface DoContext<Env, Vars> {
    readonly ctx: DurableObjectState;
    readonly env: Env;
    readonly id: DurableObjectId;
    readonly storage: DurableObjectStorage;
    readonly vars: Vars;
}
```

The generated instance exposes each method as `(...args) => Promise<Awaited<Result>>`. The `ctx` argument is injected; RPC callers never pass it.

#### `vars`: value or factory

A plain value is deep-cloned with `structuredClone` for every instance, so instances in the same isolate never share mutating state:

```ts
const Counter = defineDurableObject({
    vars: { hits: 0, recent: [] as number[] },
    methods: {
        hit(ctx) {
            ctx.vars.recent.push(++ctx.vars.hits);
            return ctx.vars.hits;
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
    vars: (state, env: { readonly GREETING: string }): SessionVars => ({
        id: state.id.toString(),
        greeting: env.GREETING,
        cache: new WeakMap<object, string>(),
        log: (line) => console.log(line),
    }),
    methods: {
        greeting: (ctx) => ctx.vars.greeting,
    },
});
```

A value that cannot be structured-cloned fails at definition time with a message pointing at the factory form. Because a function is always read as a factory, wrap a function you want stored in vars in a factory that returns it: `vars: () => ({ log: (line: string) => console.log(line) })`.

Both forms reset when the instance is evicted or hibernates; persist durable state in `ctx.storage`.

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
import { createTestDoCtx } from "@cffn/cffn";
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

`@cloudflare/vitest-plugin` runs tests in workerd and resolves `cloudflare:workers` natively, with no alias to add.

The harness exposes:

- `ctx` (the `DoContext`, which also carries the mock `DurableObjectState` as `ctx.ctx`), `env`, `vars`
- `ready` (resolves after `init`)
- `call(name, ...args)` with the same argument/result typing as the definition
- `alarm(info?)`, `fetch(request)`, `connect(socket)`
- `websocket.message/close/error`

It includes an in-memory key/value `storage` implementation and a mock `blockConcurrencyWhile`. SQL, synchronous storage, bookmarks, facets, and real WebSockets are not implemented; supply `options.state` if a test needs a different state surface.

## Worker handlers

`handlers` types a plain object as the Worker's `ExportedHandler` default export. Every field keeps the native Cloudflare signature: `(event, env, ctx)`.

```ts
import { handlers } from "@cffn/cffn";

export default handlers({
    fetch: (request, env) =>
        Response.json({ url: request.url, greeting: env.GREETING }),

    async scheduled(controller, env) {
        await env.JOB.run(controller.scheduledTime);
    },
});
```

The supported fields mirror `ExportedHandler`: `fetch`, `connect`, `tail`, `trace`, `tailStream`, `scheduled`, `test`, `email`, and `queue`. The object is returned unchanged, so omitted fields stay omitted.

`Env` defaults to `Cloudflare.Env`. Annotate an `env` parameter (`env: MyEnv`) or pass `handlers<MyEnv>(...)` to pin another environment. `QueueMessage` is inferred from an annotated `MessageBatch<T>` or set as the second type argument.

A plain `ExportedHandler` object remains fully supported; `handlers` is a typed wrapper, not a runtime adapter.

## Workflows

`defineWorkflow` compiles a functional definition into a real `WorkflowEntrypoint<Env, Params>` subclass. `cf` declares it with `exports.workflow(...)`, and the generated binding is typed as `Workflow<Params>`.

```ts
// src/order-workflow.ts
import { defineWorkflow } from "@cffn/cffn";

interface Env {
    readonly ORDERS: D1Database;
}

export interface OrderParams {
    readonly orderId: string;
    readonly amount: number;
}

export const OrderWorkflow = defineWorkflow<Env, OrderParams>()({
    init: async (_wf) => {
        // Runs in the constructor, once per instance lifetime.
    },

    steps: {
        reserve: async (wf, orderId: string) => {
            const row = await wf.env.ORDERS
                .prepare("SELECT 1 AS ok FROM orders WHERE id = ?")
                .bind(orderId)
                .first();

            return row === null ? `reservation:${orderId}` : `existing:${orderId}`;
        },

        charge: {
            run: (wf, amount: number) => `receipt:${amount}:${wf.params.orderId}`,
            retries: { limit: 3, delay: "10 seconds", backoff: "linear" },
            timeout: "1 minute",
            sensitive: "output",
            rollback: async (wf, rollback) => {
                console.log("refunding", wf.instanceId, rollback.error.message);
            },
        },
    },

    onStart: (wf) => {
        console.log("started", wf.instanceId);
    },

    async run(wf, event, step) {
        const reservation = await wf.steps.reserve(wf.params.orderId);
        const receipt = await wf.steps.charge(wf.params.amount);

        return { reservation, receipt, event: event.payload };
    },

    onComplete: (_wf, output) => {
        console.log("complete", output.receipt);
    },

    onError: (wf, error) => {
        console.error("failed", wf.instanceId, error);
    },
});
```

Export it from the Worker entry and declare both the export and the binding:

```ts
// src/index.ts
import { OrderWorkflow } from "./order-workflow.ts";

export { OrderWorkflow };

export default {
    async fetch(request: Request, env: Env) {
        const { id } = await request.json<{ id: string }>();
        const instance = await env.ORDER_WORKFLOW.create({
            id,
            params: { orderId: id, amount: 25 },
        });

        return Response.json({ id: instance.id });
    },
};
```

```ts
// cloudflare.config.ts
exports: {
    OrderWorkflow: exports.workflow({ name: "order-workflow" }),
},
env: {
    ORDER_WORKFLOW: bindings.workflow({
        name: "order-workflow",
        worker: "order-worker",
        exportName: "OrderWorkflow",
    }),
},
```

### `defineWorkflow(definition)` and `defineWorkflow<Env, Params>()(definition)`

The direct call infers steps and output. `Env` defaults to `Cloudflare.Env`; annotate a context to pin a hand-written environment. `Params` defaults to `unknown`.

When the payload must be typed, use the curried form. It fixes `Env` and `Params` before the definition is checked, so every handler and lifecycle hook gets a fully typed `wf` without annotating the event argument:

```ts
const Workflow = defineWorkflow<Env, { id: string }>()({
    steps: { load: (_wf, id: string) => id },
    run: async (wf) => ({ loaded: await wf.steps.load(wf.params.id) }),
});
```

A type argument cannot be supplied to the direct form, because TypeScript fills the remaining generics with defaults instead of inferring them.

| Field | Description |
| --- | --- |
| `steps` | Named steps `(wf, ...args) => result`, or `{ run, retries, timeout, sensitive, rollback, rollbackConfig }`. Optional when `run` uses the native `step`. |
| `run` | `(wf, event, step) => output`. Same `event`/`step` objects as the native `WorkflowEntrypoint.run`. |
| `init` / `setup` | Constructor-level hook, awaited before `onStart`/`run`. `init` wins. |
| `onStart` | Runs after `init`, before `run`, on every engine lifetime (including replays). |
| `onComplete` | Runs after `run` resolves, with the awaited output. |
| `onError` | Runs when `init`, `onStart`, `run`, or `onComplete` throws. The original error is rethrown; if the hook also throws, both are reported as an `AggregateError`. |

Each step handler receives a `wf` context:

```ts
interface WorkflowContext<Env, Params> {
    readonly ctx: ExecutionContext;
    readonly env: Env;
    readonly event: Readonly<WorkflowEvent<Params>>;
    readonly params: Readonly<Params>;
    readonly instanceId: string;
    readonly workflowName: string;
}

interface WorkflowStepContext<Env, Params> extends WorkflowContext<Env, Params> {
    readonly step: { name: string; count: number }; // native fields
    readonly attempt: number;
    readonly config: { /* native step config */ };
}
```

`run`, `onStart`, `onComplete`, and `onError` receive the same context plus the declared steps:

```ts
interface WorkflowRunContext<Env, Params, Steps> extends WorkflowContext<Env, Params> {
    readonly steps: { [K in keyof Steps]: (...args) => Promise<Result> };
    runStep<K extends keyof Steps & string>(
        name: string,
        key: K,
        ...args: StepArgs<Steps[K]>
    ): Promise<StepResult<Steps[K]>>;
}
```

Named steps are executed through the native `step.do(...)`, so retries, timeouts, replay caching, and rollbacks keep working. Use `wf.runStep("load order-1", "load", id)` when one step definition must run under dynamic, deterministic names (for example one call per payload entry).

### `getWorkflowStub(workflowClass, binding)` and `getWorkflowStub(binding)`

Wrap a Workflow binding to type the whole client surface from the compiled class:

```ts
import { getWorkflowStub } from "@cffn/cffn";

const orders = getWorkflowStub(OrderWorkflow, env.ORDER_WORKFLOW);

const instance = await orders.create({
    id: "order-1",
    params: { orderId: "order-1", amount: 25 }, // checked against OrderParams
});

const { output } = await instance.status(); // OrderOutput | undefined
```

`create`, `createBatch`, and `get` return `WorkflowStubInstance<Output>`, whose `status()` has `output?: Output` instead of `output?: unknown`. The binding already carries `Params` when it is generated from the Worker config; the class form additionally types the output and works with an untyped binding. Without the class, `getWorkflowStub(binding)` infers `Params` and leaves `Output` as `unknown`.

The getter returns the binding unchanged: it is a type-level assertion, not a wrapper, so identity and `this` behavior are preserved. Instance IDs are not resolved eagerly; use `create`, `get`, or `createBatch` on the returned client. Point the getter at the binding declared for that workflow class: nothing at runtime can verify the pairing.

`WorkflowStub` also exposes the runtime `deleteBatch(ids)`, and both `createBatch` forms (object options and the deprecated instance array) are typed with `Params`.

### Testing Workflows

`@cloudflare/vitest-plugin` exposes `introspectWorkflowInstance` to drive a real instance:

```ts
import { introspectWorkflowInstance } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("OrderWorkflow", () => {
    it("completes", async () => {
        const instance = await introspectWorkflowInstance(
            env.ORDER_WORKFLOW,
            "order-1"
        );

        await instance.modify(async (m) => {
            await m.disableSleeps();
        });

        await env.ORDER_WORKFLOW.create({
            id: "order-1",
            params: { orderId: "order-1", amount: 25 },
        });

        await instance.waitForStatus("complete");
        await expect(instance.getOutput()).resolves.toMatchObject({
            reservation: "reservation:order-1",
        });

        await instance.dispose();
    });
});
```

Always dispose the introspector, either with `await using` (requires `lib: ["esnext.disposable"]`) or explicitly with `await instance.dispose()`.

## Dynamic workflows

[Cloudflare Dynamic Workflows](https://developers.cloudflare.com/dynamic-workers/usage/dynamic-workflows/) run a different workflow implementation per tenant from one dispatcher Worker. cffn compiles the dispatcher into a `WorkflowEntrypoint` and types the metadata-tagged binding; tenant code still uses `defineWorkflow`.

```ts
// dispatcher: src/index.ts
import {
    defineDynamicWorkflow,
    DynamicWorkflowBinding,
    getDynamicWorkflowRunner,
    handlers,
} from "@cffn/cffn";

// Required: the runtime looks this class up on the dispatcher's exports.
export { DynamicWorkflowBinding };

interface Env {
    readonly LOADER: WorkerLoader;
    readonly WORKFLOWS: Workflow;
}

interface TenantMetadata {
    readonly tenantId: string;
}

export const Tenants = defineDynamicWorkflow<Env, TenantMetadata>()({
    load: async ({ env, metadata }) => {
        const stub = loadTenant(env, metadata);

        return getDynamicWorkflowRunner(stub, "TenantWorkflow");
    },
});

export const DynamicWorkflow = Tenants.entrypoint;

const loadTenant = (env: Env, metadata: TenantMetadata) =>
    env.LOADER.get(metadata.tenantId, async () => ({
        compatibilityDate: "2026-12-09",
        mainModule: "index.js",
        modules: { "index.js": await fetchTenantCode(metadata.tenantId) },
        env: {
            // Every create() is tagged with the routing metadata.
            WORKFLOWS: Tenants.bind(metadata),
        },
    }));

export default handlers({
    fetch(request, env) {
        const tenantId = request.headers.get("x-tenant-id");

        if (tenantId === null) {
            return new Response("missing x-tenant-id", { status: 400 });
        }

        return loadTenant(env, { tenantId }).getEntrypoint().fetch(request);
    },
});
```

Tenant code is an ordinary cffn workflow. It sees the user payload and a normal `WorkflowStep`; the metadata envelope is removed by the dispatcher.

```ts
// tenant module, loaded by Worker Loader
import { defineWorkflow, getWorkflowStub } from "@cffn/cffn";

interface Env {
    readonly WORKFLOWS: Workflow<{ orderId: string }>;
}

export const TenantWorkflow = defineWorkflow<Env, { orderId: string }>()({
    steps: {
        charge: (_wf, orderId: string) => `receipt:${orderId}`,
    },
    async run(wf) {
        return { receipt: await wf.steps.charge(wf.params.orderId) };
    },
});

export default {
    async fetch(request: Request, env: Env) {
        const orders = getWorkflowStub(TenantWorkflow, env.WORKFLOWS);
        const instance = await orders.create({
            params: await request.json<{ orderId: string }>(),
        });

        return Response.json({ id: await instance.id });
    },
};
```

Worker Loader does not bundle or resolve npm imports; it takes a module map. If tenant code imports `@cffn/cffn`, bundle it first (for example with `@cloudflare/worker-bundler`, putting `@cffn/cffn` in the input `package.json`). The playground tenant uses only `cloudflare:workers`, so its raw source can be passed directly.

Declare the dispatcher class with `exports.workflow({ name })` and keep the matching `WORKFLOWS` binding on its own env; the library reads `this.env[bindingName]` and the default name is `"WORKFLOWS"`. `defineDynamicWorkflow(definition)` infers `Env` from an annotated loader, and the curried form pins `Env` and `Metadata`. Override the binding name per definition or per `bind(metadata, { bindingName })` call.

Metadata is persisted on the instance payload and is visible to tenant code through `status()`; never put secrets in it. The inner event carries `payload`, `timestamp`, and `instanceId` only, so `wf.workflowName` is not forwarded. The wrapped binding forwards `create`, `createBatch`, and `get`; use the dispatcher's raw binding for `deleteBatch`. See the [dynamic workflows guide](https://cffn.rayhanhamada.workers.dev/docs/dynamic-workflows) for the full walkthrough, or the [playground](https://github.com/RayhanHamada/cffn/tree/main/examples/playground) for a Worker Loader example covered by a workerd test.

## Runtime edge cases

- **Hibernation and eviction.** `vars` is per active instance and is lost when the object is evicted or hibernates. Persist durable state in `ctx.storage`. `init` runs again on construction, so it must be idempotent. Cloudflare provides no shutdown hook: write state incrementally instead of flushing on eviction.
- **Concurrency blocking.** `init` runs inside `DurableObjectState.blockConcurrencyWhile(...)`. Do not await an event that requires this same object (for example, an RPC to itself), or construction deadlocks. Keep initialization short.
- **Alarms.** The handler only runs after `ctx.storage.setAlarm(...)`. `alarmInfo` may be `undefined` under older compatibility dates, and retries invoke the handler again.
- **Raw TCP.** `connect` is a public beta lifecycle handler. Keep the returned promise pending while the connection is in use: the runtime closes the inbound socket when it settles. Use `stub.connect(address, options)` from the caller side.
- **WebSockets.** Call `ctx.ctx.acceptWebSocket(ws)` to enable hibernation handlers. Sockets survive hibernation, but `vars` does not. Use `ws.serializeAttachment(...)` or storage for state that must survive. On compatibility dates before `2026-04-07`, call `ws.close(code, reason)` inside `webSocketClose`; newer dates auto-reply to the close frame.
- **RPC serialization.** Arguments and results must be structured-cloneable: primitives, plain objects, arrays, `Map`, `Set`, `Date`, `Error`, typed arrays, `Request`, `Response`, `Headers`, and streams. Functions, DOM nodes, and other host objects cannot cross. Validate untrusted input inside the handler; `DoSerializable<T>` is exported as an alias for the Workers serializable check.
- **Reserved names.** `fetch`, `connect`, `alarm`, `webSocketMessage`, `webSocketClose`, `webSocketError`, `dup`, `constructor`, `then`, and the stub properties `id` and `name` cannot be RPC method names. Use the definition-level `fetch`, `connect`, `alarm`, and `websocket` fields instead.
- **Stub shape.** Wrappers are prototype methods on the compiled class. Export the class itself; do not re-wrap it or copy methods off the prototype.
- **No `this`.** Handlers are invoked as plain functions, so `this` is `undefined` inside every Durable Object and Workflow handler, including `init`. The handler types declare `this: void`, so `this.something` is a compile error rather than a runtime failure. Read the instance from the first argument (`ctx.ctx`, `ctx.env`, `ctx.vars` for a Durable Object; `wf.env`, `wf.params`, `wf.steps` for a Workflow), or close over a value from the enclosing scope.
- **Build output.** `cloudflare:workers` stays external in the published bundle and is resolved by the Workers runtime, not by Node.
- **Workflow replay.** Workflows replay `run` after hibernation or a retry. Only work inside `step.do(...)` is cached; `init`, `onStart`, `onComplete`, and side effects written outside a step run again. Keep them idempotent and put side effects in steps.
- **At least one step.** The Workflows engine requires an instance to execute at least one step. A `run` that only returns a value fails at runtime; call a declared step or `step.do(...)`.
- **Step names.** Replay matches cached results by step name and call order. Use stable names and `wf.runStep(...)` for dynamic loops instead of interpolating nondeterministic values.
- **Params serialization.** Workflow payloads, step results, and step arguments must be structured-cloneable. `WorkflowSerializable<T>` aliases the Workers check.
- **Config and binding names.** `exports.workflow({ name })` sets the stable Workflow name; `bindings.workflow({ name, worker, exportName })` must use the same `name` and the exported class name. `exportName` alone does not identify the Workflow.
