---
name: cffn-worker-handlers
description: Type a Cloudflare Worker default export with cffn's handlers helper. Use when writing a Worker fetch/scheduled/queue/email/tail/trace/tailStream/connect/test handler, pinning `Env` or queue message types, or deciding whether handlers is needed at all.
license: MIT
compatibility: Requires the @cffn/cffn package and a Workers project with `cloudflare:workers` types.
metadata:
  author: RayhanHamada
  version: "0.2.0"
---

# cffn Worker handlers

`handlers` types a plain object as the Worker's `ExportedHandler` default export. Every field keeps the native Cloudflare signature `(event, env, ctx)`. It returns the object unchanged and adds nothing at runtime, so a plain object still works; `handlers` only buys type checking against the generated `Cloudflare.Env`.

The `ctx` here is the Workers `ExecutionContext` — `waitUntil`, `passThroughOnException`, `props`, `exports`. That is a different `ctx` from the `DoContext` a cffn Durable Object handler receives (`vars`, `id`, `storage`).

```ts
import { handlers } from "@cffn/cffn";

export default handlers({
    async fetch(request, env) {
        return Response.json({ url: request.url, greeting: env.GREETING });
    },
});
```

## Signature

```ts
function handlers<Env = Cloudflare.Env, QueueMessage = unknown>(
    definition: ExportedHandler<Env, QueueMessage>
): ExportedHandler<Env, QueueMessage>;
```

`HandlersDefinition<Env, QueueMessage>` is exported when you need to name the object type.

## Choosing `Env` and queue message types

Two ways to pin the environment:

- Annotate one `env` parameter: `async fetch(_request, env: MyEnv)`. Preferred — inference runs from your actual bindings.
- Pass the type argument: `handlers<MyEnv>({ ... })`.

Queue message types work the same way: annotate `queue: (batch: MessageBatch<MyMessage>, env)`, or pass the second type argument `handlers<MyEnv, MyMessage>({ ... })`.

Without either, `Env` is `Cloudflare.Env` from `cf workers types`, and queue messages are `unknown`.

## Fields

Every field is optional and matches the native `ExportedHandler` member; omitted fields are omitted from the runtime object too.

| Field | Signature | Runs when |
| --- | --- | --- |
| `fetch` | `(request, env, ctx) => Response \| Promise<Response>` | An HTTP request arrives. |
| `scheduled` | `(controller, env, ctx) => void \| Promise<void>` | A Cron Trigger fires. |
| `queue` | `(batch, env, ctx) => void \| Promise<void>` | A Queue delivers a batch. |
| `email` | `(message, env, ctx) => void \| Promise<void>` | Email Routing delivers a message. |
| `tail` | `(events, env, ctx) => void \| Promise<void>` | A tail consumer receives log events. |
| `trace` | `(traces, env, ctx) => void \| Promise<void>` | A trace consumer receives spans. |
| `tailStream` | `(event, env, ctx) => ...` | A streamed tail event arrives. |
| `connect` | `(socket, env, ctx) => void \| Promise<void>` | An inbound TCP connection is delivered. |
| `test` | `(controller, env, ctx) => void \| Promise<void>` | A test harness invokes the Worker. |

## Usage notes

- **`fetch`**: return a `Response`. Use `ctx.waitUntil(...)` for work that must outlive the response, and `ctx.passThroughOnException()` to fall through on uncaught errors.
- **`scheduled`**: `controller.scheduledTime` and `controller.cron` describe the trigger; `controller.noRetry()` disables retries.
- **`queue`**: acknowledge or retry each message (`message.ack()`, `message.retry({ delaySeconds })`), or use `batch.ackAll()`/`batch.retryAll()`. `message.attempts` counts prior deliveries.
- **`email`**: `message` is a `ForwardableEmailMessage`; `reply`, `forward`, and `setReject` are the outbound moves. `EmailMessage` comes from `cloudflare:email`.
- **`tail`/`trace`**: each receives an array plus `env` and `ctx`.
- **`tailStream`**: returns a handler object for the rest of the stream, or `undefined` to skip it.

```ts
import { handlers } from "@cffn/cffn";

interface MyEnv {
    readonly GREETING: string;
    readonly ORDERS: Queue;
}

export default handlers({
    fetch: (_request, env: MyEnv) => new Response(env.GREETING),
    async scheduled(controller, env, ctx) {
        ctx.waitUntil(env.ORDERS.send({ at: controller.scheduledTime }));
    },
    queue: async (batch, env) => {
        for (const message of batch.messages) {
            console.log(message.body, env.GREETING);
            message.ack();
        }
    },
});
```

## Edge cases

- `handlers` is a type-level wrapper; do not expect runtime validation of fields or bindings.
- Bindings are only as accurate as the generated `Cloudflare.Env`. Run `cf workers types` after changing `cloudflare.config.ts`.
- If you prefer `satisfies ExportedHandler`, that is equivalent and needs no cffn import.
- A Worker that only serves HTTP needs nothing from this skill beyond exporting the object; `handlers` matters when you want the same `Env` checked across several event types.
