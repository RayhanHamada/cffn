import { introspectWorkflowInstance } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vite-plus/test";

import { testEnv } from "./workflows.ts";

describe("dynamic order workflow", () => {
    it("runs a tenant module loaded at run time", async () => {
        const tenantId = `tenant-${crypto.randomUUID()}`;
        const orderId = `order-${crypto.randomUUID()}`;
        const id = `${tenantId}-${orderId}`;

        const instance = await introspectWorkflowInstance(
            testEnv.DYNAMIC_ORDER_WORKFLOW,
            id
        );

        await instance.modify(async (m) => {
            await m.disableSleeps();
        });

        const created = await exports.default.fetch(
            `https://example.com/dynamic-workflow?tenantId=${tenantId}&orderId=${orderId}&amount=25`,
            { method: "POST" }
        );

        await expect(created.json()).resolves.toStrictEqual({
            id,
            tenantId,
        });

        await instance.waitForStatus("complete");
        await expect(instance.getOutput()).resolves.toStrictEqual({
            tenantId,
            orderId,
            receipt: `receipt:25:${orderId}`,
        });

        const status = await exports.default.fetch(
            `https://example.com/dynamic-workflow/${id}?tenantId=${tenantId}`
        );

        await expect(status.json()).resolves.toStrictEqual({
            id,
            status: "complete",
            output: {
                tenantId,
                orderId,
                receipt: `receipt:25:${orderId}`,
            },
        });

        await instance.dispose();
    });
});
