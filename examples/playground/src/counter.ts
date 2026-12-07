import { defineDurableObject } from "cffn";

/** Environment values the counter handlers read. */
export interface CounterEnv {
    readonly GREETING: string;
}

/** Per-instance memory: lost on eviction, reset on every construction. */
export interface CounterMemory {
    hits: number;
    total: number;
    lastAlarmAt: number | null;
    calls: string[];
}

const initialMemory: CounterMemory = {
    hits: 0,
    total: 0,
    lastAlarmAt: null,
    calls: [],
};

/**
 * A counter that keeps hot state in memory and mirrors the running total to
 * Durable Object storage, so it survives eviction.
 */
export const Counter = defineDurableObject<CounterEnv>()({
    memory: initialMemory,

    init: async (doCtx) => {
        doCtx.memory.calls.push("init");

        const stored = await doCtx.storage.get<number>("total");

        if (stored !== undefined) {
            doCtx.memory.total = stored;
        }
    },

    methods: {
        async increment(doCtx, by: number) {
            doCtx.memory.hits += by;

            const total = doCtx.memory.total + by;

            doCtx.memory.total = total;
            doCtx.memory.calls.push(`increment:${by}`);
            await doCtx.storage.put("total", total);

            return { hits: doCtx.memory.hits, total };
        },

        async reset(doCtx) {
            doCtx.memory.hits = 0;
            doCtx.memory.total = 0;
            doCtx.memory.calls.push("reset");
            await doCtx.storage.delete("total");
        },

        state(doCtx) {
            return {
                id: doCtx.id.toString(),
                greeting: doCtx.env.GREETING,
                hits: doCtx.memory.hits,
                total: doCtx.memory.total,
                lastAlarmAt: doCtx.memory.lastAlarmAt,
                calls: doCtx.memory.calls,
            };
        },

        async scheduleReset(doCtx, delayMs: number) {
            const scheduledAt = Date.now() + Math.max(0, delayMs);

            await doCtx.storage.setAlarm(scheduledAt);

            return { scheduledAt };
        },
    },

    alarm: async (doCtx) => {
        doCtx.memory.hits = 0;
        doCtx.memory.lastAlarmAt = Date.now();
        doCtx.memory.calls.push("alarm");
        await doCtx.storage.put("lastAlarmAt", doCtx.memory.lastAlarmAt);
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
            hits: doCtx.memory.hits,
        });
    },

    websocket: {
        message: (doCtx, ws, message) => {
            doCtx.memory.hits += 1;
            ws.send(
                JSON.stringify({
                    type: "count",
                    hits: doCtx.memory.hits,
                    received:
                        message instanceof ArrayBuffer
                            ? new TextDecoder().decode(message)
                            : message,
                })
            );
        },
    },
});
