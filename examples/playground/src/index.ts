import { getDoStub } from "cffn";

import { Counter } from "./counter.ts";

export { BareCounter } from "./bare.ts";

export { Counter } from "./counter.ts";

/**
 * HTTP surface for the playground.
 *
 * `/` and `/ws` use the `cffn` definition via `getDoStub`.
 * `/bare/*` uses a plain `DurableObject` subclass through the typed loopback
 * namespace from `ctx.exports`, with no `cffn` involved.
 */
export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const name = url.searchParams.get("name") ?? "global";

        if (url.pathname.startsWith("/bare")) {
            return await handleBare(request, url, name, ctx);
        }

        return await handleCffn(request, url, name, env);
    },
} satisfies ExportedHandler<Env>;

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
