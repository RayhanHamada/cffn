import {
    defineDurableObject,
    defineWorkflow,
    getDoStub,
    getWorkflowStub,
} from "@cffn/cffn";
import { exports } from "cloudflare:workers";

import type { WorkflowLog } from "./types.ts";

export const Counter = defineDurableObject({
    vars: { hits: 0, total: 0 },

    init: async (ctx) => {
        ctx.vars.total = (await ctx.storage.get<number>("total")) ?? 0;
    },

    methods: {
        async increment(ctx, by: number) {
            ctx.vars.hits += by;
            ctx.vars.total += by;
            await ctx.storage.put("total", ctx.vars.total);

            return { hits: ctx.vars.hits, total: ctx.vars.total };
        },

        state(ctx) {
            return { hits: ctx.vars.hits, total: ctx.vars.total };
        },
    },
});

interface OrderParams {
    readonly orderId: string;
    readonly amount: number;
}

export const OrderWorkflow = defineWorkflow<Cloudflare.Env, OrderParams>()({
    steps: {
        reserve: (wf, orderId: string) => `reservation:${orderId}`,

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

        notify: (wf) => `notified:${wf.params.orderId}`,
    },

    async run(wf) {
        const reservation = await wf.steps.reserve(wf.params.orderId);
        const receipt = await wf.steps.charge(wf.params.amount);
        const notification = await wf.steps.notify();

        return {
            orderId: wf.params.orderId,
            reservation,
            receipt,
            notification,
        };
    },
});

export const counterFor = (name: string) =>
    getDoStub(Counter, exports.Counter, name);

export const orders = () =>
    getWorkflowStub(OrderWorkflow, exports.OrderWorkflow);

const LOG_REPLAY_TIMEOUT_MS = 150;

/** Replays the Workflow event history, then stops waiting for new events. */
export const orderLogs = async (id: string) => {
    const instance = await orders().get(id);
    const subscription = await instance.subscribe({ cursor: 0 });
    const logs: WorkflowLog[] = [];

    try {
        for (;;) {
            const timeout = Promise.withResolvers<null>();

            const timer = setTimeout(() => {
                timeout.resolve(null);
            }, LOG_REPLAY_TIMEOUT_MS);

            // oxlint-disable-next-line eslint/no-await-in-loop -- Workflow events must be replayed in order.
            const result = await Promise.race([
                subscription.next(),
                timeout.promise,
            ]);

            clearTimeout(timer);

            if (result === null || result.done === true) {
                break;
            }

            const event = result.value;

            logs.push({
                eventId: event.eventId,
                type: event.type,
                stepName: "stepName" in event ? event.stepName : null,
                timestamp: event.timestamp,
            });
        }
    } finally {
        subscription[Symbol.dispose]();
    }

    return logs;
};
