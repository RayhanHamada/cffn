---
name: cffn-workflows
description: Define, run, and call Cloudflare Workflows with cffn's defineWorkflow, getWorkflowStub, and defineDynamicWorkflow. Use when writing a workflow definition, declaring steps with retries/timeouts/rollback, typing `Env` and `Params`, handling replay and lifecycle hooks (init, onStart, onComplete, onError), reading typed output from a workflow instance, or dispatching per-tenant Dynamic Workflows through Worker Loader.
license: MIT
compatibility: Requires the @cffn/cffn package and a Workers project with `cloudflare:workers` types.
metadata:
  author: RayhanHamada
  version: "0.3.0"
---

# cffn Workflows

`defineWorkflow` compiles a functional definition into a real `WorkflowEntrypoint<Env, Params>` subclass. Named steps still execute through the native `step.do(...)`, so retries, timeouts, replay caching, and rollbacks keep working.

## Definition

```ts
import { defineWorkflow } from "@cffn/cffn";

export interface OrderParams {
    readonly orderId: string;
    readonly amount: number;
}

export const OrderWorkflow = defineWorkflow<Env, OrderParams>()({
    steps: {
        reserve: (_wf, orderId: string) => `reservation:${orderId}`,

        charge: {
            run: (wf, amount: number) => {
                if (amount <= 0) {
                    throw new Error("amount must be positive");
                }
                return `receipt:${amount}:${wf.params.orderId}`;
            },
            retries: { limit: 3, delay: "1 second", backoff: "linear" },
            timeout: "30 seconds",
        },
    },
    async run(wf) {
        const reservation = await wf.steps.reserve(wf.params.orderId);
        const receipt = await wf.steps.charge(wf.params.amount);

        return { orderId: wf.params.orderId, reservation, receipt };
    },
    onComplete: (_wf, output) => {
        console.log("completed", output.orderId);
    },
});
```

## Curried versus direct form

- `defineWorkflow({...})` infers steps and output; `Env` defaults to `Cloudflare.Env`, `Params` to `unknown`.
- `defineWorkflow<Env, Params>()({...})` pins both before handlers are inferred, so every step and hook gets a fully typed `wf`. Use it whenever the payload matters.
- A type argument cannot be passed to the direct form: TypeScript fills the rest of the generics with defaults instead of inferring them.
- For a hand-written environment with the direct form, annotate a context (`run`, `init`, or a step handler) to pin `Env`.

## Steps

A step is `(wf, ...args) => Result`, or an object `{ run, retries, timeout, sensitive, rollback, rollbackConfig }`. The return type survives at the call site.

- Steps are optional, but the Workflows engine requires at least one step to execute. A `run` that only returns a value fails at runtime.
- Replay identity is the step name plus call count. Names must be deterministic.
- For one declared step under a computed name, use `wf.runStep(name, key, ...args)` instead of interpolating non-deterministic values into the step name:

```ts
async run(wf) {
    for (const id of wf.params.ids) {
        await wf.runStep(`load ${id}`, "load", id);
    }
}
```

- Arguments and results must be structured-cloneable. `WorkflowSerializable<T>` is the exported alias for the Workers constraint.

## Context

```ts
interface WorkflowContext<Env, Params> {
    readonly ctx: ExecutionContext;
    readonly env: Env;
    readonly event: Readonly<WorkflowEvent<Params>>;
    readonly params: Readonly<Params>;
    readonly instanceId: string;
    readonly workflowName: string;
}
```

Step handlers get these fields plus the native `step`, `attempt`, and `config`. `run`, `onStart`, `onComplete`, and `onError` also get `steps` and `runStep`.

Unlike a Durable Object definition's handlers, where `ctx` is a `DoContext`, a Workflow handler's `ctx` is the standard Workers `ExecutionContext`.

## Lifecycle

Order: `init`/`setup` (constructor, once per instance lifetime) → `onStart` → `run` → `onComplete`. `init` wins if both it and `setup` are set. A failure in any of them, including `onComplete`, invokes `onError`; the original error is rethrown after the hook settles, and if the hook also throws, both are reported as an `AggregateError`.

```ts
export const Import = defineWorkflow<Env, { url: string }>()({
    init: async (_wf) => {
        // Constructor hook; idempotent.
    },
    onStart: (wf) => {
        console.log("started", wf.instanceId);
    },
    steps: { download: async (_wf, url: string) => await (await fetch(url)).text() },
    async run(wf) {
        return { text: await wf.steps.download(wf.params.url) };
    },
    onError: (wf, error) => {
        console.error("failed", wf.instanceId, error);
    },
});
```

Replay rules: a restarted instance re-executes `run` from the top. Only `step.do(...)` results (including declared steps) are cached. Hooks and side effects written outside a step run again, so keep them idempotent or move them into steps.

## Step config

| Field | Meaning |
| --- | --- |
| `retries` | `{ limit, delay, backoff }`, native `WorkflowStepConfig["retries"]` |
| `timeout` | Maximum duration of one attempt |
| `sensitive` | Mark the step output as sensitive (`"output"`) |
| `rollback` | `(wf, rollback) => ...`, registered with the native step |
| `rollbackConfig` | Retry and timeout policy for the rollback handler |

Rollback handlers run in reverse step-start order when the instance fails or is terminated with `rollback: true`. A step that fails before registering output gets `rollback.output === undefined`.

## Dynamic workflows

Dynamic Workflows load tenant code at run time. The tenant half is a normal `defineWorkflow`; the dispatcher half is `defineDynamicWorkflow`. They are opt-in: install `@cloudflare/dynamic-workflows` and import from the subpath.

```ts
// dispatcher module
import {
    defineDynamicWorkflow,
    DynamicWorkflowBinding,
    getDynamicWorkflowRunner,
} from "@cffn/cffn/dynamic-workflows";

// Required by the runtime's binding lookup.
export { DynamicWorkflowBinding };

export const Tenants = defineDynamicWorkflow<Env, { tenantId: string }>()({
    load: async ({ env, metadata }) => {
        const stub = env.LOADER.get(metadata.tenantId, async () => ({
            compatibilityDate: "2026-12-09",
            mainModule: "index.js",
            modules: { "index.js": await fetchTenantCode(metadata.tenantId) },
            env: { WORKFLOWS: Tenants.bind(metadata) },
        }));

        return getDynamicWorkflowRunner(stub, "TenantWorkflow");
    },
});

export const DynamicWorkflow = Tenants.entrypoint;
```

- `load` runs once per `run()` call, including replays, and must be deterministic for the metadata. Return the tenant `defineWorkflow` class instance or a Worker Loader entrypoint typed by `getDynamicWorkflowRunner`.
- `bind(metadata)` returns the wrapped Workflow binding to put in the Dynamic Worker's `env`. It throws unless `DynamicWorkflowBinding` is exported from the dispatcher module.
- The compiled entrypoint is a real `WorkflowEntrypoint`; register `Tenants.entrypoint` as the Workflow `class_name`.
- Tenant code calls `getWorkflowStub(TenantWorkflow, env.WORKFLOWS)` unchanged. On that side `instance.id` is an RpcPromise, so `await instance.id`.
- Metadata is persisted on the instance payload: no secrets. The inner event has `payload`, `timestamp`, and `instanceId`; `wf.workflowName` is not forwarded.
- The wrapped binding forwards `create`, `createBatch`, and `get`; use the dispatcher's raw `WORKFLOWS` binding for `deleteBatch`.
- Worker Loader takes a `modules` map and does not resolve npm imports. A tenant module that imports `@cffn/cffn` must be bundled first (for example with `@cloudflare/worker-bundler`, with `@cffn/cffn` in the input `package.json`). The playground tenant uses only `cloudflare:workers`, so it needs no package dependency.

## Typed clients

```ts
import { getWorkflowStub } from "@cffn/cffn";

const orders = getWorkflowStub(OrderWorkflow, env.ORDER_WORKFLOW);

const instance = await orders.create({
    id: "order-1",
    params: { orderId: "order-1", amount: 25 },
});

const { status, output } = await instance.status();
```

`create`, `createBatch`, and `get` return `WorkflowStubInstance<Output>` whose `status()` has `output?: Output` instead of `unknown`. The binding already carries `Params` when generated from the Worker config; the class form additionally types the output and works with an untyped binding. Without the class, `getWorkflowStub(binding)` infers `Params` and leaves `Output` as `unknown`. The getter returns the binding unchanged; nothing at runtime verifies that the class and binding belong together.

## Worker wiring

Export the class and declare both sides; names must agree.

```ts
// cloudflare.config.ts
exports: { OrderWorkflow: exports.workflow({ name: "order-workflow" }) },
env: {
    ORDER_WORKFLOW: bindings.workflow({
        name: "order-workflow",
        worker: "order-worker",
        exportName: "OrderWorkflow",
    }),
},
```

`exportName` alone does not identify the Workflow: `exports.workflow({ name })` sets the stable Workflow name, and `bindings.workflow({ name, ... })` must use the same one. Export the class from the Worker module (`export { OrderWorkflow }`).

## Edge cases

- Instance IDs: `create({ id })` throws `instance.already_exists` while an instance with that ID exists; IDs are released when the instance is deleted or its retention period expires.
- Hibernation: the engine may reconstruct the instance and replay; anything not inside a step runs again.
- Testing: use `introspectWorkflowInstance` from `cloudflare:test` inside workerd; see the `cffn-testing` skill. Always `dispose()` the introspector.
