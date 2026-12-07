/* oxlint-disable vitest/max-expects, vitest/require-mock-type-parameters -- Test bodies intentionally group assertions and use untyped spy mocks. */

import { describe, expect, expectTypeOf, it, vi } from "vite-plus/test";

import {
    type WorkflowStub,
    type WorkflowStubInstance,
    getWorkflowStub,
} from "./workflow-stub.ts";
import { defineWorkflow } from "./workflow.ts";

interface TestEnv {
    readonly GREETING: string;
}

interface OrderParams {
    readonly orderId: string;
    readonly amount: number;
}

interface OrderOutput {
    readonly orderId: string;
    readonly receipt: string;
}

const OrderWorkflow = defineWorkflow<TestEnv, OrderParams>()({
    steps: {
        charge: (_wf, amount: number) => `receipt:${amount}`,
    },
    async run(wf) {
        const receipt = await wf.steps.charge(wf.params.amount);

        const output: OrderOutput = { orderId: wf.params.orderId, receipt };

        return output;
    },
});

const createInstance = (id: string) =>
    ({
        id,
        pause: vi.fn(async () => {}),
        resume: vi.fn(async () => {}),
        terminate: vi.fn(async () => {}),
        restart: vi.fn(async () => {}),
        delete: vi.fn(async () => {}),
        status: vi.fn(async () => ({ status: "complete" as const })),
        sendEvent: vi.fn(async () => {}),
        subscribe: vi.fn(async () => ({
            next: vi.fn(async () => ({ done: true, value: undefined })),
        })),
    }) as unknown as WorkflowInstance;

const createBinding = () => {
    const instance = createInstance("order-1");

    const binding = {
        get: vi.fn(async (_id: string) => instance),
        create: vi.fn(async () => instance),
        createBatch: vi.fn(async () => ({
            created: [instance],
            errors: [],
        })),
        deleteBatch: vi.fn(async (ids: string[]) => ({
            deleted: ids.map((id) => ({ id })),
            errors: [],
        })),
    };

    return { binding, instance };
};

const asWorkflow = (binding: unknown) => binding as Workflow<OrderParams>;

describe("getWorkflowStub()", () => {
    it("returns the binding itself without wrapping it", () => {
        const { binding } = createBinding();

        const client = getWorkflowStub(OrderWorkflow, asWorkflow(binding));

        expect(client).toBe(binding);
    });

    it("forwards create, get, createBatch, and deleteBatch", async () => {
        const { binding, instance } = createBinding();

        const client = getWorkflowStub(OrderWorkflow, asWorkflow(binding));

        const created = await client.create({
            id: "order-1",
            params: { orderId: "order-1", amount: 25 },
            locationHint: "weur",
        });

        expect(binding.create).toHaveBeenCalledWith({
            id: "order-1",
            params: { orderId: "order-1", amount: 25 },
            locationHint: "weur",
        });
        expect(created).toBe(instance);

        await expect(client.get("order-1")).resolves.toBe(instance);
        expect(binding.get).toHaveBeenCalledWith("order-1");

        const batch = await client.createBatch({ count: 2 });

        expect(binding.createBatch).toHaveBeenCalledWith({ count: 2 });
        expect(batch.created).toStrictEqual([instance]);
        expect(batch.errors).toStrictEqual([]);

        const deleted = await client.deleteBatch(["order-1"]);

        expect(binding.deleteBatch).toHaveBeenCalledWith(["order-1"]);
        expect(deleted).toStrictEqual({
            deleted: [{ id: "order-1" }],
            errors: [],
        });
    });

    it("types params from the class and output on instance status", async () => {
        const { binding } = createBinding();

        const client = getWorkflowStub(OrderWorkflow, asWorkflow(binding));

        expectTypeOf(client).toEqualTypeOf<
            WorkflowStub<OrderParams, OrderOutput>
        >();
        expectTypeOf(client.create).toEqualTypeOf<
            (
                options?: WorkflowInstanceCreateOptions<OrderParams>
            ) => Promise<WorkflowStubInstance<OrderOutput>>
        >();
        expectTypeOf(client.get).toEqualTypeOf<
            (id: string) => Promise<WorkflowStubInstance<OrderOutput>>
        >();

        const instance = await client.create({
            params: { orderId: "order-1", amount: 25 },
        });

        const status = await instance.status();

        expectTypeOf(status.output).toEqualTypeOf<OrderOutput | undefined>();
    });

    it("rejects params that do not match the workflow class", () => {
        const { binding } = createBinding();

        const client = getWorkflowStub(OrderWorkflow, asWorkflow(binding));

        const assertInvalidCalls = (target: typeof client) => {
            // @ts-expect-error amount must be a number
            void target.create({ params: { orderId: "x", amount: "no" } });
            // @ts-expect-error orderId is required
            void target.create({ params: { amount: 1 } });
            // @ts-expect-error id must be a string
            void target.create({ id: 1 });
            // @ts-expect-error createBatch needs a count or instances
            void target.createBatch({});
        };

        expect(assertInvalidCalls).toBeTypeOf("function");
    });

    it("types an unparameterized binding through the class", () => {
        const untypedBinding = {} as Workflow;

        const client = getWorkflowStub(OrderWorkflow, untypedBinding);

        expectTypeOf(client).toEqualTypeOf<
            WorkflowStub<OrderParams, OrderOutput>
        >();
    });

    it("infers params from a typed binding without the class", () => {
        const { binding } = createBinding();

        const client = getWorkflowStub(asWorkflow(binding));

        expectTypeOf(client).toEqualTypeOf<
            WorkflowStub<OrderParams, unknown>
        >();
    });

    it("rejects a binding declared for a different payload", () => {
        interface OtherParams {
            readonly sku: string;
        }

        const OtherWorkflow = defineWorkflow<TestEnv, OtherParams>()({
            steps: { load: (_wf, sku: string) => sku },
            run: async (wf) => ({ sku: await wf.steps.load(wf.params.sku) }),
        });

        const { binding } = createBinding();

        const assertMismatch = () => {
            // @ts-expect-error the binding expects OrderParams, not OtherParams
            getWorkflowStub(OtherWorkflow, asWorkflow(binding));
        };

        expect(assertMismatch).toBeTypeOf("function");
    });

    it("passes the binding through untouched", () => {
        // Typing is the getter's whole job; runtime identity is the invariant.
        const callableBinding = {
            get: vi.fn(),
            create: vi.fn(),
        } as unknown as Workflow<OrderParams>;

        expect(getWorkflowStub(callableBinding)).toBe(callableBinding);
    });
});
