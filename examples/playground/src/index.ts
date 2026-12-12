import { getDoStub, getWorkflowStub, handlers } from "@cffn/cffn";
import { Scalar } from "@scalar/hono-api-reference";
import { type } from "arktype";
import type { Context } from "hono";
import { createFactory } from "hono/factory";

import { Counter } from "./counter.ts";
import { getTenantWorkflows } from "./dynamic-workflow.ts";
import { openApiDocument } from "./openapi.ts";
import { OrderWorkflow } from "./order-workflow.ts";

export { BareCounter } from "./bare.ts";

export { Counter } from "./counter.ts";

export { DynamicWorkflowBinding } from "@cffn/cffn/dynamic-workflows";

export { DynamicOrderWorkflow } from "./dynamic-workflow.ts";

export { OrderWorkflow } from "./order-workflow.ts";

interface AppEnv {
    Bindings: Env;
}

const standardSchema = <S extends type.Any>(schema: S) => ({
    "~standard": schema["~standard"],
});

const queryName = type("string").default("global");

const queryBy = type("unknown")
    .pipe(Number)
    .to("number.integer > 0")
    .default(1);

const queryDelayMs = type("unknown").pipe(Number).to("number >= 0").default(0);

const queryAmount = type("unknown").pipe(Number).to("number > 0").default(1);

const queryOrderId = type.string.atLeastLength(1);

const queryTenantId = type.string.atLeastLength(1).default("demo");

const nameQuery = standardSchema(type({ name: queryName, "+": "delete" }));

const incrementQuery = standardSchema(
    type({ name: queryName, by: queryBy, "+": "delete" })
);

const scheduleQuery = standardSchema(
    type({ name: queryName, delayMs: queryDelayMs, "+": "delete" })
);

const orderQuery = standardSchema(
    type({
        "orderId?": queryOrderId,
        amount: queryAmount,
        "+": "delete",
    })
);

const dynamicOrderQuery = standardSchema(
    type({
        "orderId?": queryOrderId,
        amount: queryAmount,
        tenantId: queryTenantId,
        "+": "delete",
    })
);

const tenantQuery = standardSchema(
    type({ tenantId: queryTenantId, "+": "delete" })
);

const factory = createFactory<AppEnv>();
const app = factory.createApp();
const { defineHandler } = factory;

app.route(
    "/",
    Scalar.serve({
        document: openApiDocument,
        pageTitle: "cffn playground API",
    })
);

app.notFound((c) =>
    c.json({ error: `no route for ${c.req.method} ${c.req.path}` }, 404)
);

const isCloudflareExecutionContext = (
    value: Context<AppEnv>["executionCtx"]
): value is ExecutionContext =>
    typeof value === "object" && value !== null && "exports" in value;

const getBare = (c: Context<AppEnv>, name: string) => {
    const { executionCtx } = c;

    if (!isCloudflareExecutionContext(executionCtx)) {
        throw new Error(
            "cffn: Hono did not receive the Worker ExecutionContext."
        );
    }

    return executionCtx.exports.BareCounter.getByName(name);
};

app.get(
    "/counter",
    defineHandler({ query: nameQuery })(async (c, { query }) => {
        const counter = getDoStub(Counter, c.env.COUNTER, query.name);

        return await counter.state();
    })
);

app.post(
    "/increment",
    defineHandler({ query: incrementQuery })(async (c, { query }) => {
        const counter = getDoStub(Counter, c.env.COUNTER, query.name);

        return await counter.increment(query.by);
    })
);

app.post(
    "/reset",
    defineHandler({ query: nameQuery })(async (c, { query }) => {
        const counter = getDoStub(Counter, c.env.COUNTER, query.name);

        await counter.reset();

        return await counter.state();
    })
);

app.post(
    "/schedule",
    defineHandler({ query: scheduleQuery })(async (c, { query }) => {
        const counter = getDoStub(Counter, c.env.COUNTER, query.name);

        return await counter.scheduleReset(query.delayMs);
    })
);

app.get(
    "/ws",
    defineHandler({ query: nameQuery })(async (c, { query }) => {
        const counter = getDoStub(Counter, c.env.COUNTER, query.name);

        return await counter.fetch(c.req.raw);
    })
);

app.get(
    "/bare",
    defineHandler({ query: nameQuery })(async (c, { query }) => {
        const bare = getBare(c, query.name);

        return { name: query.name, state: await bare.state() };
    })
);

app.post(
    "/bare/increment",
    defineHandler({ query: incrementQuery })(async (c, { query }) => {
        const bare = getBare(c, query.name);

        return await bare.increment(query.by);
    })
);

app.post(
    "/bare/reset",
    defineHandler({ query: nameQuery })(async (c, { query }) => {
        const bare = getBare(c, query.name);

        await bare.reset();

        return await bare.state();
    })
);

app.post(
    "/bare/schedule",
    defineHandler({ query: scheduleQuery })(async (c, { query }) => {
        const bare = getBare(c, query.name);

        return await bare.scheduleReset(query.delayMs);
    })
);

app.get(
    "/bare/fetch",
    defineHandler({ query: nameQuery })(async (c, { query }) => {
        const bare = getBare(c, query.name);

        return await bare.fetch(c.req.raw);
    })
);

app.get(
    "/bare/ws",
    defineHandler({ query: nameQuery })(async (c, { query }) => {
        const bare = getBare(c, query.name);

        return await bare.fetch(c.req.raw);
    })
);

app.post(
    "/workflow",
    defineHandler({ query: orderQuery })(async (c, { query }) => {
        const orders = getWorkflowStub(OrderWorkflow, c.env.ORDER_WORKFLOW);
        const orderId = query.orderId ?? crypto.randomUUID();

        const instance = await orders.create({
            id: orderId,
            params: { orderId, amount: query.amount },
        });

        return { id: instance.id };
    })
);

app.get(
    "/workflow/:id",
    defineHandler<AppEnv, "/workflow/:id">(async (c) => {
        const orders = getWorkflowStub(OrderWorkflow, c.env.ORDER_WORKFLOW);
        const id = c.req.param("id");

        const instance = await orders.get(id);
        const { status, output } = await instance.status();

        return { id, status, output };
    })
);

app.post(
    "/dynamic-workflow",
    defineHandler({ query: dynamicOrderQuery })(async (c, { query }) => {
        const workflows = getTenantWorkflows(query.tenantId);
        const orderId = query.orderId ?? crypto.randomUUID();

        const instance = await workflows.create({
            id: `${query.tenantId}-${orderId}`,
            params: { orderId, amount: query.amount },
        });

        const id = await Promise.resolve(instance.id);

        return { id, tenantId: query.tenantId };
    })
);

app.get(
    "/dynamic-workflow/:id",
    defineHandler({ query: tenantQuery })<AppEnv, "/dynamic-workflow/:id">(
        async (c, { query }) => {
            const workflows = getTenantWorkflows(query.tenantId);
            const id = c.req.param("id");

            const instance = await workflows.get(id);
            const { status, output } = await instance.status();

            return { id, status, output };
        }
    )
);

/**
 * HTTP surface for the playground, routed with Hono v5.
 *
 * Each route is a `defineHandler` handler, so a returned object becomes JSON
 * and request query parameters are validated with ArkType before the handler
 * runs. Scalar renders the OpenAPI document at `/`.
 */
export default handlers({
    fetch: async (request, env: Env, ctx) => await app.fetch(request, env, ctx),
});
