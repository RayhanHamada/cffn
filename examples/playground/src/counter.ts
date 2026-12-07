import { defineDurableObject } from "cffn";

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

    init: async (doCtx) => {
        doCtx.vars.calls.push("init");

        const stored = await doCtx.storage.get<number>("total");

        if (stored !== undefined) {
            doCtx.vars.total = stored;
        }
    },

    methods: {
        async increment(doCtx, by: number) {
            doCtx.vars.hits += by;

            const total = doCtx.vars.total + by;

            doCtx.vars.total = total;
            doCtx.vars.calls.push(`increment:${by}`);
            await doCtx.storage.put("total", total);

            return { hits: doCtx.vars.hits, total };
        },

        async reset(doCtx) {
            doCtx.vars.hits = 0;
            doCtx.vars.total = 0;
            doCtx.vars.calls.push("reset");
            await doCtx.storage.delete("total");
        },

        state(doCtx) {
            return {
                id: doCtx.id.toString(),
                hits: doCtx.vars.hits,
                total: doCtx.vars.total,
                lastAlarmAt: doCtx.vars.lastAlarmAt,
                calls: doCtx.vars.calls,
            };
        },

        async scheduleReset(doCtx, delayMs: number) {
            const scheduledAt = Date.now() + Math.max(0, delayMs);

            await doCtx.storage.setAlarm(scheduledAt);

            return { scheduledAt };
        },
    },

    alarm: async (doCtx) => {
        doCtx.vars.hits = 0;
        doCtx.vars.lastAlarmAt = Date.now();
        doCtx.vars.calls.push("alarm");
        await doCtx.storage.put("lastAlarmAt", doCtx.vars.lastAlarmAt);
    },

    fetch: (doCtx, request) => {
        if (request.headers.get("Upgrade") === "websocket") {
            const pair = new WebSocketPair();
            const [client, server] = Object.values(pair);

            doCtx.ctx.acceptWebSocket(server);

            return new Response(null, { status: 101, webSocket: client });
        }

        return Response.json({
            id: doCtx.id.toString(),
            url: request.url,
            hits: doCtx.vars.hits,
        });
    },

    websocket: {
        message: (doCtx, ws, message) => {
            doCtx.vars.hits += 1;
            ws.send(
                JSON.stringify({
                    type: "count",
                    hits: doCtx.vars.hits,
                    received:
                        message instanceof ArrayBuffer
                            ? new TextDecoder().decode(message)
                            : message,
                })
            );
        },
    },
});
