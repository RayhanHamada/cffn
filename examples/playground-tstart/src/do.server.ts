import {
    defineDurableObject,
    defineWorkflow,
    getDoStub,
    getWorkflowStub,
} from "@cffn/cffn";
import { env } from "cloudflare:workers";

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
        charge: (wf, amount: number) =>
            `receipt:${amount}:${wf.params.orderId}`,
    },

    async run(wf) {
        const receipt = await wf.steps.charge(wf.params.amount);

        return { orderId: wf.params.orderId, receipt };
    },
});

export const counterFor = (name: string) =>
    getDoStub(Counter, env.COUNTER, name);

export const orders = () => getWorkflowStub(OrderWorkflow, env.ORDER_WORKFLOW);
