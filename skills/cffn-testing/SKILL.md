---
name: cffn-testing
description: Test cffn Durable Objects, Workflows, and handlers in plain Node or the real Workers runtime with createTestDoCtx, vitest-plugin workerd tests, runDurableObjectAlarm, and introspectWorkflowInstance. Use when adding unit tests for a cffn definition, mocking Durable Object state, running tests inside workerd, or introspecting a workflow instance.
license: MIT
compatibility: Requires the @cffn/cffn package; real-runtime tests need @cloudflare/vitest-plugin and a Workers project.
metadata:
  author: RayhanHamada
  version: "0.2.0"
---

# cffn testing

Two layers: `createTestDoCtx` for a fast in-memory unit test of one definition, and `@cloudflare/vitest-plugin` for tests that run inside workerd against real Durable Objects, Workflows, and Worker exports.

## Unit tests with `createTestDoCtx`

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
    expect(test.ctx.vars).toBe(test.vars);

    await test.alarm({ isRetry: false, retryCount: 0, scheduledTime: 123 });

    const response = await test.fetch(new Request("https://example.com"));
    expect(await response.text()).toContain("hello from");
});
```

The harness accepts the definition object or the class returned by `defineDurableObject`. It exposes:

- `ctx` — the `DoContext` handed to handlers; the mock `DurableObjectState` is `ctx.state`.
- `env`, `vars` — the resolved bindings and the definition's state.
- `ready` — resolves after `init`/`setup`; rejects if they throw.
- `call(name, ...args)` — typed from the definition's method arguments and awaited result.
- `alarm(info?)`, `fetch(request)`, `connect(socket)`.
- `websocket.message/close/error`.

Options: `env` (defaults to `{}`), `id` (a `DurableObjectId` or name, default `"test"`), `vars` (overrides the definition's `vars`), and `state` (merged over the in-memory mock state). Calling a runner for a handler the definition did not declare throws.

The mock storage is key/value only. SQL, synchronous storage, bookmarks, and facets are absent; `acceptWebSocket`/`getWebSockets` are shallow mocks, and real sockets are not implemented. Pass `options.state` when a test needs a different surface.

### Plain Node needs an alias

Importing a compiled class also imports `cloudflare:workers`, which plain Node cannot resolve. Alias it:

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        alias: { "cloudflare:workers": "./test/cloudflare-workers-shim.ts" },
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

export class WorkflowEntrypoint<Env = unknown, Params = unknown> {
    protected ctx: ExecutionContext;
    protected env: Env;

    constructor(ctx: ExecutionContext, env: Env) {
        this.ctx = ctx;
        this.env = env;
    }
}
```

The shim must export every Workers base class the imported module graph touches: `DurableObject` for a compiled definition, and `WorkflowEntrypoint` too once a compiled workflow is imported. `@cloudflare/vitest-plugin` resolves `cloudflare:workers` natively, so no alias is needed there.

## Real-runtime tests in workerd

Use `@cloudflare/vitest-plugin` with the project's `cloudflare.config.ts`:

```ts
// vitest.config.ts
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
    plugins: [cloudflareTest({ config: true })],
});
```

Inside workerd, `env` and `exports` come from `cloudflare:workers`:

```ts
import { getDoStub } from "@cffn/cffn";
import { runDurableObjectAlarm } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

import { Counter } from "../src/counter.ts";

describe("worker", () => {
    it("calls the object through a typed stub", async () => {
        const counter = getDoStub(Counter, env.COUNTER, "demo");

        await expect(counter.increment(2)).resolves.toMatchObject({ hits: 2 });
    });

    it("fires an alarm", async () => {
        const counter = getDoStub(Counter, env.COUNTER, "alarm");

        await counter.increment(3);
        await counter.scheduleReset(0);

        await expect(
            runDurableObjectAlarm(env.COUNTER.get(env.COUNTER.idFromName("alarm")))
        ).resolves.toBeTruthy();
        await expect(counter.state()).resolves.toMatchObject({ hits: 0 });
    });

    it("serves the Worker entry", async () => {
        const response = await exports.default.fetch("https://example.com/?name=demo");

        await expect(response.json()).resolves.toMatchObject({ name: "demo" });
    });
});
```

`exports.default.fetch(...)` exercises the real `handlers` export end to end. WebSocket tests accept the returned `response.webSocket` and await a `message` event; the playground's `test/read-message.ts` shows a `Promise.withResolvers` helper.

## Workflow tests

`introspectWorkflowInstance` from `cloudflare:test` drives a real instance. Always dispose the introspector.

```ts
import { introspectWorkflowInstance } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it } from "vitest";

it("completes an order", async () => {
    const instance = await introspectWorkflowInstance(env.ORDER_WORKFLOW, "order-1");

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
```

Helpers: `waitForStatus("complete" | "errored")`, `getOutput()`, `getError()`, `waitForStepResult({ name })`, and `modify(m => ...)` for `disableSleeps`/`disableRetryDelays`. Use `await using` with `lib: ["esnext.disposable"]` to dispose automatically.

## Edge cases

- `status().output` is only populated once the instance completes; assert on `output`, not `status`.
- Unit harness storage is not durable across `createTestDoCtx` calls; build a new harness per test.
- `createTestDoCtx` runs `init` through a mock `blockConcurrencyWhile` that simply awaits the callback.
- In workerd, `env.<BINDING>` is typed from `.cloudflare/types`; regenerate with `cf workers types` before type-checking tests.
