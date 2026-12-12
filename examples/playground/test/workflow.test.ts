import type { WorkflowStubInstance } from "@cffn/cffn";
import { getWorkflowStub } from "@cffn/cffn";
import { introspectWorkflowInstance } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { OrderWorkflow } from "../src/order-workflow.ts";
import type { OrderOutput, OrderParams } from "../src/order-workflow.ts";
import { testEnv } from "./workflows.ts";

describe("order workflow", () => {
    it("exposes the payload type on the workflow binding", () => {
        const workflow: Workflow<OrderParams> = exports.OrderWorkflow;

        const output: Promise<OrderOutput> = Promise.resolve({
            orderId: "order-1",
            reservation: "reservation:order-1",
            receipt: "receipt:25:order-1",
        });

        expect(workflow).toBe(exports.OrderWorkflow);
        expect(output).toBeInstanceOf(Promise);
    });

    it("types create and status through getWorkflowStub", async () => {
        const orders = getWorkflowStub(OrderWorkflow, exports.OrderWorkflow);
        const id = `stub-${crypto.randomUUID()}`;

        expectTypeOf(orders.create).toEqualTypeOf<
            (
                options?: WorkflowInstanceCreateOptions<OrderParams>
            ) => Promise<WorkflowStubInstance<OrderOutput>>
        >();

        const created = await orders.create({
            id,
            params: { orderId: id, amount: 5 },
        });

        expect(created.id).toBe(id);

        const { status, output } = await created.status();

        expect(["queued", "running", "complete"]).toContain(status);
        expectTypeOf(output).toEqualTypeOf<OrderOutput | undefined>();
    });

    it("runs the cffn-defined steps and returns the output", async () => {
        const id = "order-1";

        const instance = await introspectWorkflowInstance(
            testEnv.ORDER_WORKFLOW,
            id
        );

        await instance.modify(async (m) => {
            await m.disableSleeps();
        });

        await exports.OrderWorkflow.create({
            id,
            params: { orderId: id, amount: 25 },
        });

        await instance.waitForStatus("complete");
        await expect(instance.getOutput()).resolves.toStrictEqual({
            orderId: id,
            reservation: `reservation:${id}`,
            receipt: `receipt:25:${id}`,
        });

        await expect(
            instance.waitForStepResult({ name: "reserve" })
        ).resolves.toBe(`reservation:${id}`);
    });

    it("surfaces a failing step through onError and the instance status", async () => {
        const id = "order-failing";

        const instance = await introspectWorkflowInstance(
            testEnv.ORDER_WORKFLOW,
            id
        );

        await instance.modify(async (m) => {
            await m.disableSleeps();
            await m.disableRetryDelays();
        });

        await exports.OrderWorkflow.create({
            id,
            params: { orderId: id, amount: 0 },
        });

        await instance.waitForStatus("errored");
        await expect(instance.getError()).resolves.toMatchObject({
            message: "amount must be positive",
        });

        await instance.dispose();
    });
});
