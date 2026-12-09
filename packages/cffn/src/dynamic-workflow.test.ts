/* oxlint-disable vitest/max-expects, vitest/require-mock-type-parameters, eslint/max-lines-per-function -- Integration tests exercise both halves of the dispatcher. */

import { exports as workerExports } from "cloudflare:workers";
import type {
    WorkflowEntrypoint,
    WorkflowEvent,
    WorkflowStep,
} from "cloudflare:workers";
import {
    afterEach,
    describe,
    expect,
    expectTypeOf,
    it,
    vi,
} from "vite-plus/test";

import {
    DYNAMIC_WORKFLOW_DEFINITION,
    type DynamicWorkflowRunner,
} from "./dynamic-workflow.ts";
import {
    DynamicWorkflowBinding,
    MissingDispatcherMetadataError,
    defineDynamicWorkflow,
    getDynamicWorkflowRunner,
} from "./dynamic-workflows.ts";
import { defineWorkflow } from "./workflow.ts";

interface TestEnv {
    readonly GREETING: string;
}

interface TenantParams {
    readonly name: string;
}

interface TenantOutput {
    readonly greeting: string;
}

const env: TestEnv = { GREETING: "hello" };

const createExecutionContext = () =>
    ({
        waitUntil() {},
        passThroughOnException() {},
        props: {},
        exports: {},
    }) as unknown as ExecutionContext;

const createStepHarness = () => {
    const step = {
        async do(
            name: string,
            configOrCallback: unknown,
            maybeCallback?: unknown
        ) {
            const hasConfig = typeof configOrCallback !== "function";

            const callback = (hasConfig ? maybeCallback : configOrCallback) as (
                ctx: unknown
            ) => Promise<unknown>;

            return await callback({
                step: { name, count: 1 },
                attempt: 0,
                config: hasConfig ? configOrCallback : {},
            });
        },
        async sleep() {},
        async sleepUntil() {},
        async waitForEvent() {
            return { payload: undefined, timestamp: new Date(), type: "test" };
        },
    } as unknown as WorkflowStep;

    return step;
};

const createEvent = <Params>(
    payload: Params
): Readonly<WorkflowEvent<Params>> => ({
    payload,
    timestamp: new Date(0),
    instanceId: "instance-1",
    workflowName: "dynamic-workflow",
});

const TenantWorkflow = defineWorkflow<TestEnv, TenantParams>()({
    steps: {
        greet: (_wf, name: string) => `Hello, ${name}!`,
    },
    async run(wf) {
        const output: TenantOutput = {
            greeting: await wf.steps.greet(wf.params.name),
        };

        return output;
    },
});

const createRawInstance = (id: string) =>
    ({
        id,
        pause: vi.fn(async () => {}),
        resume: vi.fn(async () => {}),
        terminate: vi.fn(async () => {}),
        restart: vi.fn(async () => {}),
        status: vi.fn(async () => ({ status: "complete" as const })),
        sendEvent: vi.fn(async () => {}),
    }) as unknown as WorkflowInstance;

const registry = workerExports as unknown as Record<string, unknown>;

interface RegisteredBinding {
    bindingName?: string;
    metadata?: Record<string, unknown>;
}

const registerBindingFactory = (rawBinding: Workflow): RegisteredBinding => {
    const registered: RegisteredBinding = {};

    registry.DynamicWorkflowBinding = (init: {
        readonly props: {
            readonly bindingName: string;
            readonly metadata: Record<string, unknown>;
        };
    }) => {
        registered.bindingName = init.props.bindingName;
        registered.metadata = init.props.metadata;

        return new DynamicWorkflowBinding(
            { props: init.props } as unknown as ExecutionContext,
            { [init.props.bindingName]: rawBinding }
        );
    };

    return registered;
};

describe(defineDynamicWorkflow, () => {
    afterEach(() => {
        delete registry.DynamicWorkflowBinding;
    });

    it("wraps create() with metadata and delegates run() to the loaded tenant", async () => {
        const rawInstance = createRawInstance("instance-1");

        const create = vi.fn(
            async (_options?: WorkflowInstanceCreateOptions) => rawInstance
        );

        const rawBinding = {
            create,
            createBatch: vi.fn(async () => ({
                created: [rawInstance],
                errors: [],
            })),
            get: vi.fn(async () => rawInstance),
            deleteBatch: vi.fn(async () => ({ deleted: [], errors: [] })),
        } as unknown as Workflow;

        const registered = registerBindingFactory(rawBinding);

        const dispatcher = defineDynamicWorkflow<
            TestEnv,
            { tenantId: string }
        >()({
            load: ({ env: bindings, metadata }) => {
                expect(metadata).toStrictEqual({ tenantId: "tenant-1" });
                expect(bindings).toBe(env);

                return new TenantWorkflow(createExecutionContext(), bindings);
            },
        });

        const binding = dispatcher.bind({ tenantId: "tenant-1" });

        expect(registered.bindingName).toBe("WORKFLOWS");
        expect(registered.metadata).toStrictEqual({ tenantId: "tenant-1" });

        await binding.create({ params: { name: "Alice" } });

        const envelope = create.mock.calls[0]?.[0]?.params;

        expect(envelope).toStrictEqual({
            __dispatcherMetadata: { tenantId: "tenant-1" },
            params: { name: "Alice" },
        });

        const entrypoint = new dispatcher.entrypoint(
            createExecutionContext(),
            env
        );

        const output = await entrypoint.run(
            createEvent(envelope),
            createStepHarness()
        );

        expect(output).toStrictEqual({ greeting: "Hello, Alice!" });
    });

    it("uses a custom binding name for the wrapped binding", () => {
        const registered = registerBindingFactory({} as Workflow);

        const dispatcher = defineDynamicWorkflow<
            TestEnv,
            { tenantId: string }
        >()({
            bindingName: "TENANT_WORKFLOWS",
            load: () => TenantWorkflow as unknown as DynamicWorkflowRunner,
        });

        dispatcher.bind({ tenantId: "tenant-1" });

        expect(registered.bindingName).toBe("TENANT_WORKFLOWS");

        dispatcher.bind(
            { tenantId: "tenant-2" },
            { bindingName: "SECOND_WORKFLOWS" }
        );

        expect(registered.bindingName).toBe("SECOND_WORKFLOWS");
    });

    it("rejects events created without the metadata envelope", async () => {
        const dispatcher = defineDynamicWorkflow({
            load: () => TenantWorkflow as unknown as DynamicWorkflowRunner,
        });

        const entrypoint = new dispatcher.entrypoint(
            createExecutionContext(),
            env
        );

        await expect(
            entrypoint.run(createEvent({ name: "Alice" }), createStepHarness())
        ).rejects.toBeInstanceOf(MissingDispatcherMetadataError);
    });

    it("throws the cffn hint when DynamicWorkflowBinding is not exported", () => {
        const dispatcher = defineDynamicWorkflow<
            TestEnv,
            { tenantId: string }
        >()({
            load: () => TenantWorkflow as unknown as DynamicWorkflowRunner,
        });

        expect(() => dispatcher.bind({ tenantId: "tenant-1" })).toThrow(
            'cffn: DynamicWorkflowBinding is not registered on `cloudflare:workers` exports. Add `export { DynamicWorkflowBinding } from "@cffn/cffn/dynamic-workflows";` to the dispatcher module.'
        );
    });

    it("validates the definition and bound metadata", () => {
        expect(() => defineDynamicWorkflow({} as never)).toThrow(
            "cffn: a dynamic workflow definition requires a `load` function."
        );

        expect(() =>
            defineDynamicWorkflow({
                bindingName: "",
                load: () => TenantWorkflow as unknown as DynamicWorkflowRunner,
            })
        ).toThrow(
            "cffn: `bindingName` must be a non-empty string when provided."
        );

        const dispatcher = defineDynamicWorkflow({
            load: () => TenantWorkflow as unknown as DynamicWorkflowRunner,
        });

        expect(() => dispatcher.bind(null as never)).toThrow(
            "cffn: dynamic workflow metadata must be an object."
        );
    });

    it("exposes the definition on the compiled entrypoint", () => {
        const definition = {
            load: () => TenantWorkflow as unknown as DynamicWorkflowRunner,
        };

        const dispatcher = defineDynamicWorkflow(definition);

        expect(dispatcher.entrypoint[DYNAMIC_WORKFLOW_DEFINITION]).toBe(
            definition
        );
    });

    it("types metadata, env, binding params, and the entrypoint", () => {
        registerBindingFactory({} as Workflow);

        const dispatcher = defineDynamicWorkflow<
            TestEnv,
            { tenantId: string },
            TenantOutput
        >()({
            load: ({ env: bindings, metadata }) => {
                expectTypeOf(metadata.tenantId).toEqualTypeOf<string>();
                expectTypeOf(bindings.GREETING).toEqualTypeOf<string>();

                return TenantWorkflow as unknown as DynamicWorkflowRunner<
                    TenantParams,
                    TenantOutput
                >;
            },
        });

        const binding = dispatcher.bind<TenantParams>({
            tenantId: "tenant-1",
        });

        expectTypeOf(binding).toEqualTypeOf<Workflow<TenantParams>>();

        const entrypoint: WorkflowEntrypoint = new dispatcher.entrypoint(
            createExecutionContext(),
            env
        );

        expect(entrypoint).toBeDefined();
    });
});

describe(getDynamicWorkflowRunner, () => {
    it("reads a named entrypoint and forwards options", () => {
        const runner = {
            async run() {
                return "done";
            },
        } satisfies DynamicWorkflowRunner;

        const getEntrypoint = vi.fn(() => runner);
        const options = { props: { tenantId: "tenant-1" } };

        const resolved = getDynamicWorkflowRunner<unknown, string>(
            { getEntrypoint } as unknown as WorkerStub,
            "TenantWorkflow",
            options
        );

        expect(resolved).toBe(runner);
        expect(getEntrypoint).toHaveBeenCalledWith("TenantWorkflow", options);
    });

    it("rejects an empty export name", () => {
        expect(() =>
            getDynamicWorkflowRunner(
                { getEntrypoint: () => ({}) } as unknown as WorkerStub,
                ""
            )
        ).toThrow(
            "cffn: a dynamic workflow export name must be a non-empty string."
        );
    });

    it("accepts a Worker Loader stub without a cast", () => {
        const resolve = (stub: WorkerStub) =>
            getDynamicWorkflowRunner<TenantParams, TenantOutput>(
                stub,
                "TenantWorkflow"
            );

        expect(resolve).toBeTypeOf("function");
    });

    it("types params and output through the helper", () => {
        const runner = getDynamicWorkflowRunner<TenantParams, TenantOutput>(
            { getEntrypoint: () => ({}) } as unknown as WorkerStub,
            "TenantWorkflow"
        );

        expectTypeOf(runner).toEqualTypeOf<
            DynamicWorkflowRunner<TenantParams, TenantOutput>
        >();
    });
});
