/* oxlint-disable typescript/no-redundant-type-constituents -- Mirrors Cloudflare's own WorkflowEntrypoint constraint: `unknown` keeps Params optional while still allowing an explicit structured-clone check. */
import { WorkflowEntrypoint } from "cloudflare:workers";
import type {
    WorkflowEvent,
    WorkflowRollbackContext,
    WorkflowStep,
    WorkflowStepConfig,
    WorkflowStepContext as NativeWorkflowStepContext,
    WorkflowStepRollbackConfig,
} from "cloudflare:workers";

/** A value accepted as a Workflow parameter or step result. */
export type WorkflowSerializable<Value> = Rpc.Serializable<Value>;

/** Phantom property used to recover a workflow's normalized definition. */
export const WORKFLOW_DEFINITION: unique symbol = Symbol.for(
    "cffn.workflow.definition"
);

/** Context shared by every workflow handler. */
export interface WorkflowContext<
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
> {
    /** The Worker execution context for this instance lifetime. */
    readonly ctx: ExecutionContext;
    /** The Worker environment bindings. */
    readonly env: Env;
    /** The full event that started this instance. */
    readonly event: Readonly<WorkflowEvent<Params>>;
    /** Shorthand for `event.payload`. */
    readonly params: Readonly<Params>;
    /** Shorthand for `event.instanceId`. */
    readonly instanceId: string;
    /** Shorthand for `event.workflowName`. */
    readonly workflowName: string;
}

/** Context passed to the constructor-level `init`/`setup` hook. */
export interface WorkflowInitContext<Env> {
    /** The Worker execution context for this instance lifetime. */
    readonly ctx: ExecutionContext;
    /** The Worker environment bindings. */
    readonly env: Env;
}

/**
 * Context passed to a declared step handler.
 *
 * The native step fields (`step`, `attempt`, `config`) are copied from the
 * `WorkflowStepContext` that Workflows hands to `step.do(...)`.
 */
export interface WorkflowStepContext<
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
>
    extends WorkflowContext<Env, Params>, NativeWorkflowStepContext {}

/** A declared workflow step handler. */
export type WorkflowStepHandler<
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
    Args extends unknown[],
    Result,
> = (
    this: void,
    wf: WorkflowStepContext<Env, Params>,
    ...args: Args
) => Result | Promise<Result>;

/**
 * Options for a wrapped workflow step.
 *
 * The retry, timeout, and sensitive fields map directly to the native
 * `WorkflowStepConfig` passed as the second argument to `step.do(...)`.
 */
export interface WorkflowStepDefinition<
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
> {
    /** The step body. Its arguments are supplied at the call site. */
    readonly run: WorkflowStepHandler<Env, Params, never[], unknown>;
    /** Retry policy for this step. */
    readonly retries?: WorkflowStepConfig["retries"];
    /** Maximum duration for one attempt of this step. */
    readonly timeout?: WorkflowStepConfig["timeout"];
    /** Mark the step output as sensitive. */
    readonly sensitive?: WorkflowStepConfig["sensitive"];
    /**
     * Compensating action registered with the native step. It runs in reverse
     * start order when the instance is terminated with `rollback: true`.
     */
    readonly rollback?: (
        this: void,
        wf: WorkflowContext<Env, Params>,
        rollback: WorkflowRollbackContext
    ) => void | Promise<void>;
    /** Retry and timeout policy for the rollback handler itself. */
    readonly rollbackConfig?: WorkflowStepRollbackConfig;
}

/** A step entry: a bare handler or a wrapped definition with options. */
export type WorkflowStepEntry<
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
> =
    | WorkflowStepHandler<Env, Params, never[], unknown>
    | WorkflowStepDefinition<Env, Params>;

/** A map of step names to handlers. */
export type WorkflowSteps<
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
> = Record<string, WorkflowStepEntry<Env, Params>>;

/** Extracts a step's declared arguments. */
export type WorkflowStepArgs<Entry> = Entry extends (
    wf: never,
    ...args: infer Args
) => unknown
    ? Args
    : Entry extends {
            readonly run: (wf: never, ...args: infer Args) => unknown;
        }
      ? Args
      : never;

/** Extracts a step's declared result. */
export type WorkflowStepResult<Entry> = Entry extends (
    wf: never,
    ...args: never[]
) => infer Result
    ? Awaited<Result>
    : Entry extends {
            readonly run: (wf: never, ...args: never[]) => infer Result;
        }
      ? Awaited<Result>
      : never;

/** The callable surface of one declared step. */
export type WorkflowPublicStep<Entry> = (
    ...args: WorkflowStepArgs<Entry>
) => Promise<WorkflowStepResult<Entry>>;

/** Maps a steps record to its typed callable surface. */
export type WorkflowPublicSteps<Steps> = {
    [Key in keyof Steps]: WorkflowPublicStep<Steps[Key]>;
};

/** Context passed to `run`, `start`, `end`, and `error`. */
export interface WorkflowRunContext<
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
    Steps extends WorkflowSteps<Env, Params> = WorkflowSteps<Env, Params>,
> extends WorkflowContext<Env, Params> {
    /** Declared steps, bound to this instance's native `WorkflowStep`. */
    readonly steps: WorkflowPublicSteps<Steps>;
    /**
     * Runs a declared step under a custom step name, for deterministic
     * dynamic steps (for example one step per list entry).
     *
     * ```ts
     * for (const id of event.payload.ids) {
     *   await wf.runStep(`load ${id}`, "load", id);
     * }
     * ```
     */
    runStep: <Key extends keyof Steps & string>(
        name: string,
        key: Key,
        ...args: WorkflowStepArgs<Steps[Key]>
    ) => Promise<WorkflowStepResult<Steps[Key]>>;
}

/** The `run` callback of a workflow definition. */
export type WorkflowRunHandler<
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
    Steps extends WorkflowSteps<Env, Params> = WorkflowSteps<Env, Params>,
    Output = unknown,
> = (
    this: void,
    wf: WorkflowRunContext<Env, Params, Steps>,
    event: Readonly<WorkflowEvent<Params>>,
    step: WorkflowStep
) => Output | Promise<Output>;

/** A functional workflow definition. */
export interface WorkflowDefinition<
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
    Steps extends WorkflowSteps<Env, Params>,
    Output,
> {
    /**
     * Declares named steps that `run` can call through `wf.steps`.
     *
     * Optional: `run` still receives the native `step` object, so a workflow
     * can call `step.do(...)` directly. At least one step must run overall;
     * the engine enforces this.
     */
    readonly steps?: Steps;
    /**
     * The workflow body. Receives the same `event` and `step` objects as a
     * native `WorkflowEntrypoint.run`, plus the `wf` context.
     */
    readonly run: (
        this: void,
        wf: WorkflowRunContext<Env, Params, Steps>,
        event: Readonly<WorkflowEvent<Params>>,
        step: WorkflowStep
    ) => Output | Promise<Output>;
    /**
     * Constructor hook, run once per instance lifetime before `start`/`run`.
     * It runs again after hibernation or a restart, so keep it idempotent.
     */
    readonly init?: (
        this: void,
        wf: WorkflowInitContext<Env>
    ) => void | Promise<void>;
    /** Alias for {@link init}; `init` wins when both are provided. */
    readonly setup?: (
        this: void,
        wf: WorkflowInitContext<Env>
    ) => void | Promise<void>;
    /**
     * Runs after `init` and before `run` on every engine lifetime, including
     * replays after hibernation. Put side effects in declared steps.
     */
    readonly onStart?: (
        this: void,
        wf: WorkflowRunContext<Env, Params, Steps>
    ) => void | Promise<void>;
    /**
     * Runs after `run` resolves, before the output is returned to the
     * Workflows engine. A thrown error moves the instance to `errored` and
     * invokes {@link onError}.
     */
    readonly onComplete?: (
        this: void,
        wf: WorkflowRunContext<Env, Params, Steps>,
        output: Awaited<Output>
    ) => void | Promise<void>;
    /**
     * Runs when `init`, `onStart`, `run`, or `onComplete` throws. The original
     * error is rethrown after the hook settles.
     */
    readonly onError?: (
        this: void,
        wf: WorkflowRunContext<Env, Params, Steps>,
        error: unknown
    ) => void | Promise<void>;
}

/** The instance shape of a compiled workflow. */
export interface WorkflowInstance<
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
    Steps extends WorkflowSteps<Env, Params>,
    Output,
> extends WorkflowEntrypoint<Env, Params> {
    readonly run: (
        event: Readonly<WorkflowEvent<Params>>,
        step: WorkflowStep
    ) => Promise<Awaited<Output>>;
    readonly [WORKFLOW_DEFINITION]?: WorkflowDefinition<
        Env,
        Params,
        Steps,
        Output
    >;
}

/**
 * A compiled workflow class accepted by the Workflows binding boundary.
 *
 * Export it from the Worker module and declare it with
 * `exports.workflow({ name })` (or the equivalent Wrangler export).
 */
export interface WorkflowClass<
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
    Steps extends WorkflowSteps<Env, Params>,
    Output,
> {
    new (
        ctx: ExecutionContext,
        env: Env
    ): WorkflowInstance<Env, Params, Steps, Output>;
    readonly prototype: WorkflowInstance<Env, Params, Steps, Output>;
    readonly [WORKFLOW_DEFINITION]?: WorkflowDefinition<
        Env,
        Params,
        Steps,
        Output
    >;
}

/** A compiled workflow class with its parameters erased for generic helpers. */
export interface AnyWorkflowClass {
    new (ctx: ExecutionContext, env: never): Rpc.WorkflowEntrypointBranded;
    readonly prototype: Rpc.WorkflowEntrypointBranded;
    readonly [WORKFLOW_DEFINITION]?: unknown;
}

/** Extracts the environment type from a compiled workflow class. */
export type WorkflowClassEnv<Class> =
    Class extends WorkflowClass<
        infer Env,
        infer _Params,
        infer _Steps,
        infer _Run
    >
        ? Env
        : never;

/** Extracts the params type from a compiled workflow class. */
export type WorkflowClassParams<Class> =
    Class extends WorkflowClass<
        infer _Env,
        infer Params,
        infer _Steps,
        infer _Output
    >
        ? Params
        : never;

/** Extracts the output type from a compiled workflow class. */
export type WorkflowClassOutput<Class> =
    Class extends WorkflowClass<
        infer _Env,
        infer _Params,
        infer _Steps,
        infer Output
    >
        ? Awaited<Output>
        : never;

interface RuntimeState {
    readonly ready: Promise<void>;
}

type StepInvoker = (
    name: string,
    entry: WorkflowStepEntry<unknown, unknown>,
    args: readonly unknown[]
) => Promise<unknown>;

const normalizeStep = (
    entry: WorkflowStepEntry<unknown, unknown>
): WorkflowStepDefinition<unknown, unknown> =>
    typeof entry === "function" ? { run: entry } : entry;

const toStepConfig = (
    step: WorkflowStepDefinition<unknown, unknown>
): WorkflowStepConfig | undefined => {
    const config: WorkflowStepConfig = {};
    let hasConfig = false;

    if (step.retries !== undefined) {
        config.retries = step.retries;
        hasConfig = true;
    }

    if (step.timeout !== undefined) {
        config.timeout = step.timeout;
        hasConfig = true;
    }

    if (step.sensitive !== undefined) {
        config.sensitive = step.sensitive;
        hasConfig = true;
    }

    return hasConfig ? config : undefined;
};

interface NativeStepLike {
    do: (
        name: string,
        configOrCallback: unknown,
        callback?: unknown,
        rollbackOptions?: unknown
    ) => Promise<unknown>;
}

const toNativeStep = (step: WorkflowStep): NativeStepLike =>
    step as unknown as NativeStepLike;

const createStepInvoker =
    <Env, Params extends WorkflowSerializable<Params> | unknown>(
        base: WorkflowContext<Env, Params>,
        step: WorkflowStep
    ): StepInvoker =>
    async (name, entry, args) => {
        const normalized = normalizeStep(entry);
        const config = toStepConfig(normalized);
        const { rollback } = normalized;
        const { rollbackConfig } = normalized;

        const handler = normalized.run as unknown as (
            wf: WorkflowStepContext<Env, Params>,
            ...callArgs: unknown[]
        ) => unknown;

        const callback = async (nativeCtx: NativeWorkflowStepContext) => {
            const stepCtx: WorkflowStepContext<Env, Params> = {
                ...base,
                step: nativeCtx.step,
                attempt: nativeCtx.attempt,
                config: nativeCtx.config,
            };

            return await handler(stepCtx, ...args);
        };

        const rollbackOptions =
            rollback === undefined
                ? undefined
                : {
                      rollback: async (ctx: WorkflowRollbackContext) => {
                          await rollback(base, ctx);
                      },
                      rollbackConfig,
                  };

        if (config === undefined) {
            return await toNativeStep(step).do(name, callback, rollbackOptions);
        }

        return await toNativeStep(step).do(
            name,
            config,
            callback,
            rollbackOptions
        );
    };

const createRunContext = <
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
    Steps extends WorkflowSteps<Env, Params>,
>(
    base: WorkflowContext<Env, Params>,
    step: WorkflowStep,
    stepDefinitions: Steps
): WorkflowRunContext<Env, Params, Steps> => {
    const invokeStep = createStepInvoker(base, step);
    const steps = {} as WorkflowPublicSteps<Steps>;

    for (const key of Object.keys(stepDefinitions) as (keyof Steps &
        string)[]) {
        const entry = stepDefinitions[key] as WorkflowStepEntry<
            unknown,
            unknown
        >;

        Object.defineProperty(steps, key, {
            enumerable: true,
            value: async (...args: unknown[]) =>
                await invokeStep(key, entry, args),
        });
    }

    return {
        ...base,
        steps,
        async runStep(name, key, ...args) {
            const entry = stepDefinitions[key];

            if (entry === undefined) {
                throw new Error(
                    `cffn: no workflow step named "${key}" is defined.`
                );
            }

            return (await invokeStep(
                name,
                entry as WorkflowStepEntry<unknown, unknown>,
                args
            )) as WorkflowStepResult<Steps[typeof key]>;
        },
    };
};

const compileWorkflow = <
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
    Steps extends WorkflowSteps<Env, Params>,
    Output,
>(
    definition: WorkflowDefinition<Env, Params, Steps, Output>
): WorkflowClass<Env, Params, Steps, Output> => {
    const initHandler = definition.init ?? definition.setup;
    const startHandler = definition.onStart;
    const completeHandler = definition.onComplete;
    const errorHandler = definition.onError;
    const runHandler = definition.run;

    const stepDefinitions = (definition.steps ?? {}) as WorkflowSteps<
        Env,
        Params
    > as Steps;

    const states = new WeakMap<object, RuntimeState>();

    class CompiledWorkflow extends WorkflowEntrypoint<Env, Params> {
        constructor(ctx: ExecutionContext, env: Env) {
            super(ctx, env);

            const initialize = async (): Promise<void> => {
                if (initHandler !== undefined) {
                    await initHandler({ ctx, env });
                }
            };

            const ready = initialize();

            void ready.catch(() => {});

            states.set(this, { ready });
        }

        async run(
            event: Readonly<WorkflowEvent<Params>>,
            step: WorkflowStep
        ): Promise<Awaited<Output>> {
            const state = states.get(this);

            if (state === undefined) {
                throw new Error(
                    "cffn: Workflow run() called on an instance that was not constructed by the compiled class."
                );
            }

            const base: WorkflowContext<Env, Params> = {
                ctx: this.ctx,
                env: this.env,
                event,
                params: event.payload,
                instanceId: event.instanceId,
                workflowName: event.workflowName,
            };

            const wf = createRunContext(base, step, stepDefinitions);

            try {
                await state.ready;

                if (startHandler !== undefined) {
                    await startHandler(wf);
                }

                const output = await runHandler(wf, event, step);

                if (completeHandler !== undefined) {
                    await completeHandler(wf, output);
                }

                return output;
            } catch (error) {
                if (errorHandler === undefined) {
                    throw error;
                }

                try {
                    await errorHandler(wf, error);
                } catch (hookError) {
                    throw new AggregateError(
                        [error, hookError],
                        "cffn: workflow failed and its error hook also failed.",
                        { cause: hookError }
                    );
                }

                throw error;
            }
        }
    }

    Object.defineProperty(CompiledWorkflow, WORKFLOW_DEFINITION, {
        configurable: true,
        value: definition,
    });

    return CompiledWorkflow;
};

/** Infers steps and output from a definition with a fixed environment/params. */
export type DefineWorkflowWith<
    Env,
    Params extends WorkflowSerializable<Params> | unknown,
> = <
    const Steps extends WorkflowSteps<Env, Params> = WorkflowSteps<Env, Params>,
    Output = unknown,
>(
    definition: WorkflowDefinition<Env, Params, Steps, Output>
) => WorkflowClass<Env, Params, Steps, Output>;

/**
 * Call signatures for {@link defineWorkflow}.
 *
 * - Direct: `defineWorkflow({...})` infers steps and output, defaults `Env` to
 *   `Cloudflare.Env` and `Params` to `unknown`.
 * - Curried: `defineWorkflow<Env, Params>()({...})` pins both while still
 *   inferring steps and output.
 */
export interface DefineWorkflow {
    <
        Env = Cloudflare.Env,
        Params extends WorkflowSerializable<Params> | unknown = unknown,
        const Steps extends WorkflowSteps<Env, Params> = WorkflowSteps<
            Env,
            Params
        >,
        Output = unknown,
    >(
        definition: WorkflowDefinition<Env, Params, Steps, Output>
    ): WorkflowClass<Env, Params, Steps, Output>;

    <
        Env = Cloudflare.Env,
        Params extends WorkflowSerializable<Params> | unknown = unknown,
    >(): DefineWorkflowWith<Env, Params>;
}

const defineWorkflowImpl = (definition?: unknown): unknown => {
    if (definition === undefined) {
        return (next: unknown) =>
            compileWorkflow(
                next as WorkflowDefinition<
                    unknown,
                    unknown,
                    WorkflowSteps<unknown, unknown>,
                    unknown
                >
            );
    }

    return compileWorkflow(
        definition as WorkflowDefinition<
            unknown,
            unknown,
            WorkflowSteps<unknown, unknown>,
            unknown
        >
    );
};

/**
 * Defines a Workflow from a functional definition.
 *
 * ```ts
 * export const WelcomeWorkflow = defineWorkflow<Env, { email: string }>()({
 *   steps: {
 *     sendEmail: async (wf, to: string) => {
 *       await wf.env.EMAIL.send({ to, subject: "Welcome" });
 *     },
 *   },
 *   run: async (wf) => {
 *     await wf.steps.sendEmail(wf.params.email);
 *
 *     return { sent: true };
 *   },
 * });
 * ```
 *
 * Use the curried form whenever the payload must be typed: it fixes `Env` and
 * `Params` before handlers are inferred. `Env` defaults to `Cloudflare.Env`;
 * annotate a context (`init`, `run`, or a step handler) to pin a hand-written
 * environment type. `Params` else defaults to `unknown`.
 *
 * The returned class extends `WorkflowEntrypoint<Env, Params>`, so a generated
 * Workflow binding is typed as `Workflow<Params>`. A valid Workflow must call
 * at least one step; the engine enforces this.
 */
export const defineWorkflow = defineWorkflowImpl as unknown as DefineWorkflow;

/**
 * Compiles a workflow definition without the public inference signature.
 *
 * @internal
 */
export const compileWorkflowDefinition = compileWorkflow;
