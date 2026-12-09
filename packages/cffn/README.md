# @cffn/cffn

A small, functional API over Cloudflare Workers, Durable Objects, and Workflows. Describe state and behavior in plain objects and get typed RPC, lifecycle hooks, and tests — compiled to real `DurableObject`, `WorkflowEntrypoint`, and `ExportedHandler` classes.

[Documentation](https://cffn.rayhanhamada.workers.dev/) · [Examples](https://github.com/RayhanHamada/cffn/tree/main/examples)

## Install

```bash
npm install @cffn/cffn
```

Requires a compatibility date on or after `2024-04-03`. Workers projects must include the runtime types, unless `cf workers types` generates them:

```json
{
    "compilerOptions": {
        "types": ["@cloudflare/workers-types"]
    }
}
```

## Durable Objects

```ts
import { defineDurableObject, getDoStub, type DoContext } from "@cffn/cffn";

interface Env {
    readonly COUNTER: DurableObjectNamespace;
    readonly GREETING: string;
}

interface CounterVars {
    hits: number;
}

export const Counter = defineDurableObject({
    vars: { hits: 0 } satisfies CounterVars,

    init: (ctx: DoContext<Env, CounterVars>) => {
        ctx.vars.hits = 0;
    },

    methods: {
        increment(ctx, by: number) {
            ctx.vars.hits += by;
            return ctx.vars.hits;
        },

        async describe(ctx) {
            const persistedHits =
                (await ctx.storage.get<number>("persisted-hits")) ?? 0;

            return {
                greeting: ctx.env.GREETING,
                hits: ctx.vars.hits,
                persistedHits,
                id: ctx.id.toString(),
            };
        },
    },

    alarm: async (ctx, info) => {
        await ctx.storage.put("last-alarm", info?.scheduledTime ?? 0);
    },

    fetch: (ctx, request) =>
        new Response(`hello from ${ctx.id.toString()}: ${request.url}`),
});
```

`Counter` is a real `DurableObject<Env>` subclass: export it from the Worker and declare the Durable Object binding as usual. A definition also supports `init`/`setup`, `connect`, and hibernatable `websocket` handlers (`message`, `close`, `error`).

Call it through a typed stub:

```ts
const counter = getDoStub(Counter, env.COUNTER, "global"); // idFromName("global")
const hits = await counter.increment(1); // number
```

Inside a definition, `ctx` is a `DoContext` (`ctx`, `env`, `id`, `storage`, `vars`), not the Worker's `ExecutionContext`. `getDoStub` injects it and types the remaining arguments and result. The target can be a name, a `DurableObjectId`, `{ newUniqueId: {} }`, or `{ idFromString: string }`.

### `vars`

- A plain value is `structuredClone`d per instance. For non-cloneable state (functions, `WeakMap`, class instances) or values that depend on `env`, use a `(state, env) => Vars` factory and annotate its parameter and return type.
- `vars` resets on eviction and hibernation. Persist durable state in `ctx.storage`.
- `init`/`setup` runs inside `blockConcurrencyWhile` before any event, so keep it idempotent and short.

## Workflows

```ts
import { defineWorkflow, getWorkflowStub } from "@cffn/cffn";

export interface OrderParams {
    readonly orderId: string;
    readonly amount: number;
}

export const OrderWorkflow = defineWorkflow<Env, OrderParams>()({
    steps: {
        charge: (wf, amount: number) =>
            `receipt:${wf.params.orderId}:${amount}`,
    },

    async run(wf) {
        return { receipt: await wf.steps.charge(wf.params.amount) };
    },
});

const orders = getWorkflowStub(OrderWorkflow, env.ORDER_WORKFLOW);
const instance = await orders.create({
    params: { orderId: "order-1", amount: 25 }, // checked against OrderParams
});
const { output } = await instance.status(); // typed output
```

`OrderWorkflow` compiles to a `WorkflowEntrypoint<Env, OrderParams>` subclass. The curried `defineWorkflow<Env, Params>()(definition)` form fixes `Env` and `Params` before the definition is checked; the direct form infers them.

Steps accept `retries`, `timeout`, `sensitive`, and `rollback`. `run` receives the native `event` and `step` objects. Lifecycle hooks are `init`/`setup`, `onStart`, `onComplete`, and `onError`.

For Dynamic Workflows, `defineDynamicWorkflow` compiles a dispatcher and `getDynamicWorkflowRunner` types Worker Loader entrypoints. See the [dynamic workflows guide](https://cffn.rayhanhamada.workers.dev/docs/dynamic-workflows).

## Worker handlers

```ts
import { handlers } from "@cffn/cffn";

export default handlers({
    fetch: (request, env) => Response.json({ url: request.url }),
});
```

`handlers` types a plain object as an `ExportedHandler`; every field keeps the native `(event, env, ctx)` signature. `Env` defaults to `Cloudflare.Env`, so generated binding types flow through. Annotate an `env` parameter or call `handlers<MyEnv>(...)` to pin a hand-written environment. A plain `ExportedHandler` object remains fully supported.

## Testing

```ts
import { createTestDoCtx } from "@cffn/cffn";

const test = createTestDoCtx(Counter, {
    env: { COUNTER: {} as DurableObjectNamespace, GREETING: "hello" },
});

await expect(test.call("increment", 2)).resolves.toBe(2);
expect(test.vars.hits).toBe(2);
```

`createTestDoCtx` runs a definition without workerd, with an in-memory storage implementation and a mock `blockConcurrencyWhile`. It exposes `ctx`, `env`, `vars`, `ready`, `call`, `alarm`, `fetch`, `connect`, and the `websocket` handlers.

Under plain Node/Vitest, alias `cloudflare:workers` to a minimal `DurableObject` constructor shim, because the compiled class imports the Workers base class. `@cloudflare/vitest-plugin` resolves it natively with no alias.

## API

| Export | Description |
| --- | --- |
| `defineDurableObject` | Compiles a definition into a `DurableObject` subclass. |
| `getDoStub` | Typed RPC stub from a Durable Object namespace. |
| `defineWorkflow` | Compiles a definition into a `WorkflowEntrypoint` subclass. |
| `getWorkflowStub` | Typed workflow client: `create`, `get`, `createBatch`. |
| `handlers` | Types a Worker default export as an `ExportedHandler`. |
| `createTestDoCtx` | Unit-tests a Durable Object definition. |
| `defineDynamicWorkflow`, `getDynamicWorkflowRunner`, `DynamicWorkflowBinding` | Dynamic Workflows dispatcher helpers. |

## Good to know

- RPC arguments and results must be structured-cloneable. Reserved names (`fetch`, `connect`, `alarm`, `webSocket*`, `dup`, `constructor`, `then`, `id`, `name`) cannot be method names.
- Handlers have no `this`; read `ctx` or `wf`.
- Workflows replay `run`: keep side effects inside steps, use stable step names, and execute at least one step.
- `cloudflare:workers` stays external in the published bundle and is resolved by the Workers runtime.

Full guides and every API detail: [cffn.rayhanhamada.workers.dev](https://cffn.rayhanhamada.workers.dev/).
