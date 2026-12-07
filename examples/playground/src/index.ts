import { getDoStub } from "cffn";

import { Counter } from "./counter.ts";

export { Counter } from "./counter.ts";

/**
 * HTTP surface for the playground.
 *
 * Every route resolves a named Durable Object and speaks to it through the
 * typed stub returned by `getDoStub`.
 */
export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const name = url.searchParams.get("name") ?? "global";
        const counter = getDoStub(Counter, env.COUNTER, name);

        if (url.pathname === "/ws") {
            return await counter.fetch(request);
        }

        if (url.pathname === "/increment" && request.method === "POST") {
            const by = Number(url.searchParams.get("by") ?? "1");

            if (!Number.isInteger(by) || by <= 0) {
                return Response.json(
                    { error: "by must be a positive integer" },
                    { status: 400 }
                );
            }

            return Response.json(await counter.increment(by));
        }

        if (url.pathname === "/reset" && request.method === "POST") {
            await counter.reset();

            return Response.json(await counter.state());
        }

        if (url.pathname === "/schedule" && request.method === "POST") {
            const delayMs = Number(url.searchParams.get("delayMs") ?? "0");

            return Response.json(await counter.scheduleReset(delayMs));
        }

        return Response.json({
            name,
            state: await counter.state(),
        });
    },
} satisfies ExportedHandler<Env>;
