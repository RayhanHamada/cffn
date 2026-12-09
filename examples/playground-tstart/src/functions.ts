import { createServerFn } from "@tanstack/react-start";

import { counterFor, orderLogs, orders } from "./do.server.ts";

export const readCounter = createServerFn({ method: "GET" }).handler(
    async () => await counterFor("global").state()
);

export const incrementCounter = createServerFn({ method: "POST" })
    .validator((by: number) => by)
    .handler(async ({ data: by }) => {
        const counter = counterFor("global");

        await counter.increment(by);

        return await counter.state();
    });

const orderSnapshot = async (id: string) => {
    const instance = await orders().get(id);
    const { status, output } = await instance.status();

    return {
        id,
        status,
        output: output ?? null,
        logs: await orderLogs(id),
    };
};

export const startOrder = createServerFn({ method: "POST" })
    .validator((amount: number) => {
        if (!Number.isInteger(amount) || amount <= 0) {
            throw new Error("amount must be a positive integer");
        }

        return amount;
    })
    .handler(async ({ data: amount }) => {
        const instance = await orders().create({
            params: { orderId: crypto.randomUUID(), amount },
        });

        return await orderSnapshot(instance.id);
    });

export const readOrder = createServerFn({ method: "GET" })
    .validator((id: string) => id)
    .handler(async ({ data: id }) => await orderSnapshot(id));
