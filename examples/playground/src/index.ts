import { getDoStub, getWorkflowStub, handlers } from "@cffn/cffn";

import { Counter } from "./counter.ts";
import { getTenantWorkflows } from "./dynamic-workflow.ts";
import { OrderWorkflow } from "./order-workflow.ts";

export { BareCounter } from "./bare.ts";

export { Counter } from "./counter.ts";

export { DynamicWorkflowBinding } from "@cffn/cffn/dynamic-workflows";

export { DynamicOrderWorkflow } from "./dynamic-workflow.ts";

export { OrderWorkflow } from "./order-workflow.ts";

const handleBare = async (
    request: Request,
    url: URL,
    name: string,
    ctx: ExecutionContext
) => {
    const bare = ctx.exports.BareCounter.getByName(name);

    if (url.pathname === "/bare/increment" && request.method === "POST") {
        const by = readAmount(url);

        return by === null
            ? invalidAmount()
            : Response.json(await bare.increment(by));
    }

    if (url.pathname === "/bare/reset" && request.method === "POST") {
        await bare.reset();

        return Response.json(await bare.state());
    }

    if (url.pathname === "/bare/schedule" && request.method === "POST") {
        const delayMs = Number(url.searchParams.get("delayMs") ?? "0");

        return Response.json(await bare.scheduleReset(delayMs));
    }

    if (url.pathname === "/bare/fetch" || url.pathname === "/bare/ws") {
        return await bare.fetch(request);
    }

    return Response.json({ name, state: await bare.state() });
};

const handleWorkflow = async (request: Request, url: URL, env: Env) => {
    const orders = getWorkflowStub(OrderWorkflow, env.ORDER_WORKFLOW);

    if (url.pathname === "/workflow" && request.method === "POST") {
        const orderId = url.searchParams.get("orderId") ?? crypto.randomUUID();
        const amount = Number(url.searchParams.get("amount") ?? "1");

        if (!Number.isFinite(amount) || amount <= 0) {
            return Response.json(
                { error: "amount must be a positive number" },
                { status: 400 }
            );
        }

        const instance = await orders.create({
            id: orderId,
            params: { orderId, amount },
        });

        return Response.json({ id: instance.id });
    }

    if (!url.pathname.startsWith("/workflow/")) {
        return Response.json(
            { error: "use POST /workflow or GET /workflow/<id>" },
            { status: 404 }
        );
    }

    const id = url.pathname.slice("/workflow/".length);
    const instance = await orders.get(id);
    const { status, output } = await instance.status();

    return Response.json({ id, status, output });
};

const handleDynamicWorkflow = async (request: Request, url: URL) => {
    const tenantId = url.searchParams.get("tenantId") ?? "demo";
    const workflows = getTenantWorkflows(tenantId);

    if (url.pathname === "/dynamic-workflow" && request.method === "POST") {
        const orderId = url.searchParams.get("orderId") ?? crypto.randomUUID();
        const amount = Number(url.searchParams.get("amount") ?? "1");

        if (!Number.isFinite(amount) || amount <= 0) {
            return Response.json(
                { error: "amount must be a positive number" },
                { status: 400 }
            );
        }

        const instance = await workflows.create({
            id: `${tenantId}-${orderId}`,
            params: { orderId, amount },
        });

        const id = await Promise.resolve(instance.id);

        return Response.json({ id, tenantId });
    }

    if (!url.pathname.startsWith("/dynamic-workflow/")) {
        return Response.json(
            {
                error: "use POST /dynamic-workflow or GET /dynamic-workflow/<id>",
            },
            { status: 404 }
        );
    }

    const id = url.pathname.slice("/dynamic-workflow/".length);
    const instance = await workflows.get(id);
    const { status, output } = await instance.status();

    return Response.json({ id, status, output });
};

const handleCffn = async (
    request: Request,
    url: URL,
    name: string,
    env: Env
) => {
    const counter = getDoStub(Counter, env.COUNTER, name);

    if (url.pathname === "/ws") {
        return await counter.fetch(request);
    }

    if (url.pathname === "/increment" && request.method === "POST") {
        const by = readAmount(url);

        return by === null
            ? invalidAmount()
            : Response.json(await counter.increment(by));
    }

    if (url.pathname === "/reset" && request.method === "POST") {
        await counter.reset();

        return Response.json(await counter.state());
    }

    if (url.pathname === "/schedule" && request.method === "POST") {
        const delayMs = Number(url.searchParams.get("delayMs") ?? "0");

        return Response.json(await counter.scheduleReset(delayMs));
    }

    return Response.json({ name, state: await counter.state() });
};

const readAmount = (url: URL) => {
    const by = Number(url.searchParams.get("by") ?? "1");

    return Number.isInteger(by) && by > 0 ? by : null;
};

const invalidAmount = () =>
    Response.json({ error: "by must be a positive integer" }, { status: 400 });

const fetchHandler: ExportedHandlerFetchHandler<Env> = async (
    request,
    env,
    ctx
) => {
    const url = new URL(request.url);
    const name = url.searchParams.get("name") ?? "global";

    if (url.pathname.startsWith("/bare")) {
        return await handleBare(request, url, name, ctx);
    }

    if (url.pathname.startsWith("/workflow")) {
        return await handleWorkflow(request, url, env);
    }

    if (url.pathname.startsWith("/dynamic-workflow")) {
        return await handleDynamicWorkflow(request, url);
    }

    return await handleCffn(request, url, name, env);
};

/**
 * HTTP surface for the playground.
 *
 * `/` and `/ws` use the `@cffn/cffn` definition via `getDoStub`.
 * `/bare/*` uses a plain `DurableObject` subclass through the typed loopback
 * namespace from `ctx.exports`, with no `@cffn/cffn` involved.
 */
export default handlers({ fetch: fetchHandler });
