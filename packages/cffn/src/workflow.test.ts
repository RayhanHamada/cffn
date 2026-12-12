/* oxlint-disable vitest/max-expects -- Test bodies intentionally group assertions. */

import { WorkflowEntrypoint } from "cloudflare:workers";
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";
import { describe, expect, expectTypeOf, it, vi } from "vite-plus/test";

import {
    type WorkflowDefinition,
    type WorkflowSteps,
    defineWorkflow,
} from "./workflow.ts";

type StepArgs = unknown[];

interface StepRecord {
    readonly name: string;
    readonly args: StepArgs;
    readonly config: unknown;
    readonly rollback: unknown;
}

const createStepHarness = () => {
    const records: StepRecord[] = [];

    const step = {
        async do(
            name: string,
            configOrCallback: unknown,
            maybeCallback?: unknown,
            maybeRollback?: unknown
        ) {
            const hasConfig = typeof configOrCallback !== "function";

            const callback = (hasConfig ? maybeCallback : configOrCallback) as (
                ctx: unknown
            ) => Promise<unknown>;

            const rollback = hasConfig ? maybeRollback : maybeCallback;

            const config = hasConfig ? configOrCallback : undefined;

            records.push({ name, args: [], config, rollback });

            return await callback({
                step: { name, count: 1 },
                attempt: 0,
                config: config ?? {},
            });
        },
        async sleep() {},
        async sleepUntil() {},
        async waitForEvent() {
            return { payload: undefined, timestamp: new Date(), type: "test" };
        },
    } as unknown as WorkflowStep;

    return { records, step };
};

const createExecutionContext = () =>
    ({
        waitUntil() {},
        passThroughOnException() {},
        props: {},
        exports: {},
    }) as unknown as ExecutionContext;

const createEvent = <Params>(
    payload: Params
): Readonly<WorkflowEvent<Params>> => ({
    payload,
    timestamp: new Date(0),
    instanceId: "instance-1",
    workflowName: "TestWorkflow",
});

interface TestEnv {
    readonly GREETING: string;
}

const env: TestEnv = { GREETING: "hello" };

describe(defineWorkflow, () => {
    it("runs declared steps and returns the run output", async () => {
        const Workflow = defineWorkflow({
            steps: {
                add: (_wf, a: number, b: number) => a + b,
                double: { run: async (_wf, value: number) => value * 2 },
            },
            async run(wf) {
                const sum = await wf.steps.add(2, 3);

                return { doubled: await wf.steps.double(sum) };
            },
        });

        const { records, step } = createStepHarness();
        const instance = new Workflow(createExecutionContext(), env);

        const output = await instance.run(createEvent({}), step);

        expect(output).toStrictEqual({ doubled: 10 });
        expect(records.map((record) => record.name)).toStrictEqual([
            "add",
            "double",
        ]);
    });

    it("passes the event, params, instance data, and native step context", async () => {
        const Workflow = defineWorkflow({
            steps: {
                inspect: (wf, label: string) => ({
                    label,
                    greeting: wf.env.GREETING,
                    params: wf.params,
                    instanceId: wf.instanceId,
                    workflowName: wf.workflowName,
                    nativeStep: wf.step,
                    attempt: wf.attempt,
                }),
            },
            async run(wf, event) {
                return {
                    event: event.payload,
                    result: await wf.steps.inspect("x"),
                };
            },
        });

        const { step } = createStepHarness();
        const instance = new Workflow(createExecutionContext(), env);
        const payload = { id: "order-1" };

        const output = await instance.run(createEvent(payload), step);

        expect(output).toStrictEqual({
            event: payload,
            result: {
                label: "x",
                greeting: "hello",
                params: payload,
                instanceId: "instance-1",
                workflowName: "TestWorkflow",
                nativeStep: { name: "inspect", count: 1 },
                attempt: 0,
            },
        });
    });

    it("forwards wrapped step config and rollback to the native step", async () => {
        const rollback =
            vi.fn<(wf: unknown, rollback: unknown) => Promise<void>>();

        const rollbackConfig = { timeout: 1000 };

        const Workflow = defineWorkflow({
            steps: {
                charge: {
                    run: (_wf, amount: number) => amount,
                    retries: {
                        limit: 3,
                        delay: "10 seconds",
                        backoff: "linear",
                    },
                    timeout: "1 minute",
                    sensitive: "output",
                    rollback,
                    rollbackConfig,
                },
            },
            async run(wf) {
                return await wf.steps.charge(5);
            },
        });

        const { records, step } = createStepHarness();
        const instance = new Workflow(createExecutionContext(), env);

        await instance.run(createEvent({}), step);

        expect(records[0]?.config).toStrictEqual({
            retries: { limit: 3, delay: "10 seconds", backoff: "linear" },
            timeout: "1 minute",
            sensitive: "output",
        });

        const rollbackOptions = records[0]?.rollback as {
            rollback: (ctx: unknown) => Promise<void>;
            rollbackConfig: unknown;
        };

        const nativeRollback = {
            ctx: { step: { name: "charge", count: 1 }, attempt: 0, config: {} },
            error: new Error("failed"),
            output: 5,
        };

        expect(rollbackOptions.rollbackConfig).toStrictEqual(rollbackConfig);
        await rollbackOptions.rollback(nativeRollback);
        expect(rollback).toHaveBeenCalledOnce();
        expect(rollback.mock.calls[0]?.[1]).toBe(nativeRollback);
    });

    it("runs declared steps under dynamic names with runStep", async () => {
        const Workflow = defineWorkflow<Cloudflare.Env, { ids: string[] }>()({
            steps: { load: (_wf, id: string) => `loaded:${id}` },
            async run(wf, event) {
                return await Promise.all(
                    event.payload.ids.map(
                        async (id) => await wf.runStep(`load ${id}`, "load", id)
                    )
                );
            },
        });

        const { records, step } = createStepHarness();
        const instance = new Workflow(createExecutionContext(), env);

        const output = await instance.run(
            createEvent({ ids: ["a", "b"] }),
            step
        );

        expect(output).toStrictEqual(["loaded:a", "loaded:b"]);
        expect(records.map((record) => record.name)).toStrictEqual([
            "load a",
            "load b",
        ]);
    });

    it("rejects runStep calls for unknown steps", async () => {
        const Workflow = defineWorkflow({
            steps: { known: () => 1 },
            async run(wf) {
                const runStep = wf.runStep as unknown as (
                    name: string,
                    key: string
                ) => Promise<unknown>;

                return await runStep("custom", "missing");
            },
        });

        const { step } = createStepHarness();
        const instance = new Workflow(createExecutionContext(), env);

        await expect(instance.run(createEvent({}), step)).rejects.toThrow(
            'cffn: no workflow step named "missing" is defined.'
        );
    });

    it("runs init, onStart, and onComplete in order", async () => {
        const calls: string[] = [];

        const Workflow = defineWorkflow({
            init: (wf) => {
                calls.push(`init:${wf.env.GREETING}`);
            },
            steps: { step: () => calls.push("step") },
            onStart: (wf) => {
                calls.push(`start:${wf.instanceId}`);
            },
            async run(wf) {
                await wf.steps.step();

                return { ok: true };
            },
            onComplete: (_wf, output) => {
                calls.push(`complete:${String(output.ok)}`);
            },
        });

        const { step } = createStepHarness();
        const instance = new Workflow(createExecutionContext(), env);

        await instance.run(createEvent({ id: "one" }), step);

        expect(calls).toStrictEqual([
            "init:hello",
            "start:instance-1",
            "step",
            "complete:true",
        ]);
    });

    it("prefers init over setup and blocks run until init settles", async () => {
        const { promise: gate, resolve: release } =
            Promise.withResolvers<void>();

        const Workflow = defineWorkflow({
            init: async () => {
                await gate;
            },
            setup: () => {
                throw new Error("setup should not run");
            },
            steps: { step: () => "done" },
            async run(wf) {
                return await wf.steps.step();
            },
        });

        const { step } = createStepHarness();
        const instance = new Workflow(createExecutionContext(), env);
        let settled = false;

        const run = instance.run(createEvent({}), step).then((value) => {
            settled = true;

            return value;
        });

        await Promise.resolve();
        expect(settled).toBeFalsy();

        release();
        await expect(run).resolves.toBe("done");
    });

    it("invokes onError and rethrows the original error", async () => {
        const onError = vi.fn<(wf: unknown, error: unknown) => void>();
        const failure = new Error("boom");

        const Workflow = defineWorkflow({
            init: () => {
                throw failure;
            },
            steps: { step: () => 1 },
            run: () => "unreachable",
            onError,
        });

        const { step } = createStepHarness();
        const instance = new Workflow(createExecutionContext(), env);

        await expect(instance.run(createEvent({}), step)).rejects.toBe(failure);
        expect(onError).toHaveBeenCalledOnce();
        expect(onError.mock.calls[0]?.[1]).toBe(failure);
    });

    it("aggregates the original and hook errors when onError throws", async () => {
        const failure = new Error("run failed");
        const hookFailure = new Error("hook failed");

        const Workflow = defineWorkflow({
            steps: { step: () => 1 },
            async run(wf) {
                await wf.steps.step();

                throw failure;
            },
            onError: () => {
                throw hookFailure;
            },
        });

        const { step } = createStepHarness();
        const instance = new Workflow(createExecutionContext(), env);

        const error = await instance
            .run(createEvent({}), step)
            .catch((error_: unknown) => error_);

        expect(error).toBeInstanceOf(AggregateError);
        expect((error as AggregateError).errors).toStrictEqual([
            failure,
            hookFailure,
        ]);
    });

    it("rejects runs started on an instance not built by the class", async () => {
        const Workflow = defineWorkflow({
            steps: { step: () => 1 },
            run: () => "done",
        });

        const { step } = createStepHarness();

        const instance = Object.create(Workflow.prototype) as InstanceType<
            typeof Workflow
        >;

        await expect(instance.run(createEvent({}), step)).rejects.toThrow(
            "cffn: Workflow run() called on an instance that was not constructed by the compiled class."
        );
    });

    it("can use the native step object when no steps are declared", async () => {
        const Workflow = defineWorkflow({
            run: async (_wf, _event, step) =>
                await step.do("native", async () => "native-result"),
        });

        const { records, step } = createStepHarness();
        const instance = new Workflow(createExecutionContext(), env);

        await expect(instance.run(createEvent({}), step)).resolves.toBe(
            "native-result"
        );
        expect(records.map((record) => record.name)).toStrictEqual(["native"]);
    });

    it("infers env, params, steps, and output from curried generics", () => {
        const Workflow = defineWorkflow<TestEnv, { id: string }>()({
            steps: { load: (_wf, id: string) => id },
            async run(wf) {
                const greeting: string = wf.env.GREETING;
                const id: string = wf.params.id;
                const loaded: string = await wf.steps.load(id);

                return { greeting, loaded };
            },
        });

        const instance = new Workflow(createExecutionContext(), env);

        const result: Promise<{ greeting: string; loaded: string }> =
            instance.run(createEvent({ id: "one" }), createStepHarness().step);

        const entrypoint: WorkflowEntrypoint<TestEnv, { id: string }> =
            instance;

        expect(result).toBeInstanceOf(Promise);
        expect(entrypoint).toBe(instance);
    });

    it("extends WorkflowEntrypoint and can be bound as a workflow export", () => {
        const Workflow = defineWorkflow({
            steps: { step: () => 1 },
            run: () => "done",
        });

        const instance = new Workflow(createExecutionContext(), env);

        expect(instance).toBeInstanceOf(Workflow);
        expect(instance).toBeInstanceOf(WorkflowEntrypoint);
        expect(Object.getPrototypeOf(instance)).toBe(Workflow.prototype);
        expect(Object.getPrototypeOf(Workflow.prototype)).toBe(
            WorkflowEntrypoint.prototype
        );
    });

    it("types every handler with this: void", () => {
        type Definition = WorkflowDefinition<
            TestEnv,
            { id: string },
            WorkflowSteps<TestEnv, { id: string }>,
            unknown
        >;

        type Step = NonNullable<Definition["steps"]>[string];

        expectTypeOf<
            ThisParameterType<NonNullable<Definition["init"]>>
        >().toEqualTypeOf<void>();
        expectTypeOf<
            ThisParameterType<NonNullable<Definition["run"]>>
        >().toEqualTypeOf<void>();
        expectTypeOf<
            ThisParameterType<NonNullable<Definition["onStart"]>>
        >().toEqualTypeOf<void>();
        expectTypeOf<
            ThisParameterType<NonNullable<Definition["onComplete"]>>
        >().toEqualTypeOf<void>();
        expectTypeOf<
            ThisParameterType<NonNullable<Definition["onError"]>>
        >().toEqualTypeOf<void>();
        expectTypeOf<
            ThisParameterType<Extract<Step, (...args: never[]) => unknown>>
        >().toEqualTypeOf<void>();
        expectTypeOf<
            ThisParameterType<
                NonNullable<
                    Extract<Step, { readonly run: unknown }>["rollback"]
                >
            >
        >().toEqualTypeOf<void>();
    });

    it("runs every handler with an undefined this", async () => {
        const lifecycle: unknown[] = [];
        const step: unknown[] = [];
        const contexts: unknown[] = [];

        const Workflow = defineWorkflow<TestEnv, { id: string }>()({
            init(wf) {
                // `this` is `void`, which is assignable to `unknown`, so the
                // receiver can be captured and asserted at runtime.
                lifecycle.push(this);
                contexts.push(wf.env);
            },
            steps: {
                load(wf) {
                    step.push(this);
                    contexts.push(wf);

                    return 1;
                },
            },
            onStart(wf) {
                lifecycle.push(this);
                contexts.push(wf);
            },
            run(wf) {
                lifecycle.push(this);
                contexts.push(wf);

                void wf.steps.load();

                return { loaded: wf.params.id };
            },
            onComplete(wf, output) {
                lifecycle.push(this);
                contexts.push(wf, output);
            },
            onError(wf, error) {
                lifecycle.push(this);
                contexts.push(wf, error);
            },
        });

        const instance = new Workflow(createExecutionContext(), env);
        const { step: nativeStep } = createStepHarness();

        await instance.run(createEvent({ id: "one" }), nativeStep);

        expect(lifecycle).toStrictEqual([
            undefined,
            undefined,
            undefined,
            undefined,
        ]);
        expect(step).toStrictEqual([undefined]);
        expect(contexts[0]).toBe(env);
        expect(contexts[1]).toMatchObject({ instanceId: "instance-1" });
        expect(contexts[2]).toMatchObject({ instanceId: "instance-1" });
        expect(contexts[3]).toMatchObject({ instanceId: "instance-1" });
        expect(contexts[4]).toMatchObject({ instanceId: "instance-1" });
        expect(contexts[5]).toStrictEqual({ loaded: "one" });
        expect(contexts).toHaveLength(6);
    });

    it("omits step config fields that are not set", async () => {
        const Workflow = defineWorkflow({
            steps: {
                charge: {
                    run: (_wf, amount: number) => amount,
                    retries: { limit: 2, delay: "1 second" },
                },
            },
            async run(wf) {
                return await wf.steps.charge(5);
            },
        });

        const { records, step } = createStepHarness();

        await new Workflow(createExecutionContext(), env).run(
            createEvent({}),
            step
        );

        expect(records[0]?.config).toStrictEqual({
            retries: { limit: 2, delay: "1 second" },
        });
    });

    it("calls a bare step without config or rollback options", async () => {
        const Workflow = defineWorkflow({
            steps: { load: (_wf, id: string) => id },
            async run(wf) {
                return await wf.steps.load("a");
            },
        });

        const { records, step } = createStepHarness();

        await new Workflow(createExecutionContext(), env).run(
            createEvent({}),
            step
        );

        expect(records[0]?.config).toBeUndefined();
        expect(records[0]?.rollback).toBeUndefined();
    });

    it("forwards rollback options for a step without retry config", async () => {
        const rollback = vi.fn<(wf: unknown, ctx: unknown) => Promise<void>>();
        const rollbackConfig = { timeout: 500 };

        const Workflow = defineWorkflow({
            steps: {
                charge: {
                    run: (_wf, amount: number) => amount,
                    rollback,
                    rollbackConfig,
                },
            },
            async run(wf) {
                return await wf.steps.charge(5);
            },
        });

        const { records, step } = createStepHarness();

        await new Workflow(createExecutionContext(), env).run(
            createEvent({}),
            step
        );

        expect(records[0]?.config).toBeUndefined();

        const options = records[0]?.rollback as {
            rollback: (ctx: unknown) => Promise<void>;
            rollbackConfig: unknown;
        };

        expect(options.rollbackConfig).toStrictEqual(rollbackConfig);

        await options.rollback({});

        expect(rollback).toHaveBeenCalledOnce();
    });
});
