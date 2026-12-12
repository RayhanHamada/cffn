import { defineDurableObject } from "@cffn/cffn";

/** Per-instance vars: lost on eviction, reset on every construction. */
export interface CounterVars {
    hits: number;
    total: number;
    lastAlarmAt: number | null;
    calls: string[];
}

const initialVars: CounterVars = {
    hits: 0,
    total: 0,
    lastAlarmAt: null,
    calls: [],
};

/**
 * A counter that keeps hot state in vars and mirrors the running total to
 * Durable Object storage, so it survives eviction.
 */
export const Counter = defineDurableObject({
    vars: initialVars,

    init: async (ctx) => {
        ctx.vars.calls.push("init");

        const stored = await ctx.storage.get<number>("total");

        if (stored !== undefined) {
            ctx.vars.total = stored;
        }
    },

    methods: {
        async increment(ctx, by: number) {
            ctx.vars.hits += by;

            const total = ctx.vars.total + by;

            ctx.vars.total = total;
            ctx.vars.calls.push(`increment:${by}`);
            await ctx.storage.put("total", total);

            return { hits: ctx.vars.hits, total };
        },

        async reset(ctx) {
            ctx.vars.hits = 0;
            ctx.vars.total = 0;
            ctx.vars.calls.push("reset");
            await ctx.storage.delete("total");
        },

        state(ctx) {
            return {
                id: ctx.id.toString(),
                hits: ctx.vars.hits,
                total: ctx.vars.total,
                lastAlarmAt: ctx.vars.lastAlarmAt,
                calls: ctx.vars.calls,
            };
        },

        async scheduleReset(ctx, delayMs: number) {
            const scheduledAt = Date.now() + Math.max(0, delayMs);

            await ctx.storage.setAlarm(scheduledAt);

            return { scheduledAt };
        },
    },

    alarm: async (ctx) => {
        ctx.vars.hits = 0;
        ctx.vars.lastAlarmAt = Date.now();
        ctx.vars.calls.push("alarm");
        await ctx.storage.put("lastAlarmAt", ctx.vars.lastAlarmAt);
    },

    fetch: (ctx, request) => {
        if (request.headers.get("Upgrade") === "websocket") {
            const pair = new WebSocketPair();
            const [client, server] = Object.values(pair);

            ctx.state.acceptWebSocket(server);

            return new Response(null, { status: 101, webSocket: client });
        }

        return Response.json({
            id: ctx.id.toString(),
            url: request.url,
            hits: ctx.vars.hits,
        });
    },

    websocket: {
        message: (ctx, ws, message) => {
            ctx.vars.hits += 1;
            ws.send(
                JSON.stringify({
                    type: "count",
                    hits: ctx.vars.hits,
                    received:
                        message instanceof ArrayBuffer
                            ? new TextDecoder().decode(message)
                            : message,
                })
            );
        },
    },
});
