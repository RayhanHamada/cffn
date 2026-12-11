# @cffn/cffn

A small, functional API over Cloudflare Durable Objects, Workflows, and Workers. Define plain objects, get typed RPC and real platform classes.

[Documentation](https://cffn.rayhanhamada.workers.dev/) · [Examples](https://github.com/RayhanHamada/cffn/tree/main/examples)

## Install

```bash
npm install @cffn/cffn
```

Requires compatibility date `2024-04-03` or later and the Workers runtime types, unless `cf workers types` generates them:

```json
{
    "compilerOptions": {
        "types": ["@cloudflare/workers-types"]
    }
}
```

## Durable Objects

```ts
import { defineDurableObject, getDoStub } from "@cffn/cffn";

interface CounterVars {
    hits: number;
}

export const Counter = defineDurableObject({
    vars: { hits: 0 } satisfies CounterVars,

    init: (ctx) => {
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

`Counter` is a real `DurableObject` subclass: export it and bind it as usual. Also supports `init`/`setup`, `connect`, and hibernatable `websocket` handlers.

Call it through a typed stub:

```ts
const counter = getDoStub(Counter, env.COUNTER, "global"); // idFromName("global")
const hits = await counter.increment(1); // number
```

`ctx` is a `DoContext` (`state`, `env`, `id`, `storage`, `vars`), not the Worker's `ExecutionContext`. `state` is the raw Cloudflare `DurableObjectState`. `Env` defaults to `Cloudflare.Env`. Targets: a name, a `DurableObjectId`, `{ newUniqueId: {} }`, or `{ idFromString: string }`.

### `vars`

- Plain values are `structuredClone`d per instance. Use `(state, env) => Vars` for non-cloneable or env-dependent state.
- `vars` resets on eviction and hibernation; persist durable state in `ctx.storage`.
- `init`/`setup` runs inside `blockConcurrencyWhile`; keep it idempotent and short.

## Workflows

```ts
import { defineWorkflow, getWorkflowStub } from "@cffn/cffn";

export interface OrderParams {
    readonly orderId: string;
    readonly amount: number;
}

export const OrderWorkflow = defineWorkflow<Cloudflare.Env, OrderParams>()({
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

`OrderWorkflow` compiles to a `WorkflowEntrypoint` subclass. The curried form pins `Env` and `Params`; the direct form infers them.

Steps support `retries`, `timeout`, `sensitive`, and `rollback`. Lifecycle hooks: `init`/`setup`, `onStart`, `onComplete`, `onError`.

Dynamic Workflows: `defineDynamicWorkflow` compiles a dispatcher and `getDynamicWorkflowRunner` types Worker Loader entrypoints. They are opt-in: install `@cloudflare/dynamic-workflows` alongside cffn and import the dispatcher helpers from `@cffn/cffn/dynamic-workflows`:

```bash
npm install @cloudflare/dynamic-workflows
```

See the [guide](https://cffn.rayhanhamada.workers.dev/docs/dynamic-workflows).

## Worker handlers

```ts
import { handlers } from "@cffn/cffn";

export default handlers({
    fetch: (request, env) => Response.json({ url: request.url }),
});
```

`handlers` types a Worker default export as an `ExportedHandler`, keeping native `(event, env, ctx)` signatures. `Env` defaults to `Cloudflare.Env`; annotate `env` or pass `handlers<MyEnv>()` to override.

## Testing

```ts
import { createTestDoCtx } from "@cffn/cffn";

const test = createTestDoCtx(Counter);

await expect(test.call("increment", 2)).resolves.toBe(2);
expect(test.vars.hits).toBe(2);
```

`createTestDoCtx` runs a definition without workerd, with in-memory storage and a mock `blockConcurrencyWhile`. Exposes `ctx` (with the mock `DurableObjectState` at `ctx.state`), `env`, `vars`, `ready`, `call`, `alarm`, `fetch`, `connect`, and the `websocket` handlers.

Under Node/Vitest, alias `cloudflare:workers` to a constructor shim, or use `@cloudflare/vitest-plugin`, which resolves it natively.

## API

| Export | Description |
| --- | --- |
| `defineDurableObject` | Compiles a definition into a `DurableObject` subclass. |
| `getDoStub` | Typed RPC stub from a Durable Object namespace. |
| `defineWorkflow` | Compiles a definition into a `WorkflowEntrypoint` subclass. |
| `getWorkflowStub` | Typed workflow client: `create`, `get`, `createBatch`. |
| `handlers` | Types a Worker default export as an `ExportedHandler`. |
| `createTestDoCtx` | Unit-tests a Durable Object definition. |
| `defineDynamicWorkflow`, `getDynamicWorkflowRunner`, `DynamicWorkflowBinding` | Dynamic Workflows dispatcher helpers, from the optional `@cffn/cffn/dynamic-workflows` subpath. |

## Good to know

- RPC arguments and results must be structured-cloneable. Reserved names (`fetch`, `connect`, `alarm`, `webSocket*`, `dup`, `constructor`, `then`, `id`, `name`) cannot be method names.
- Handlers have no `this`; read `ctx` or `wf`.
- Workflows replay `run`: keep side effects inside steps, use stable step names, and execute at least one step.
- `cloudflare:workers` stays external in the published bundle and is resolved by the Workers runtime.

Full guides and every API detail: [cffn.rayhanhamada.workers.dev](https://cffn.rayhanhamada.workers.dev/).
