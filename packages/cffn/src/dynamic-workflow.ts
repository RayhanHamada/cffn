/* oxlint-disable typescript/method-signature-style -- Method signatures keep runners and loader stubs assignable from classes whose `run`/`getEntrypoint` name concrete types. */
import {
    type DispatcherMetadata,
    type LoadWorkflowRunnerContext,
    type WorkflowRunner as CloudflareWorkflowRunner,
    createDynamicWorkflowEntrypoint,
    wrapWorkflowBinding,
} from "@cloudflare/dynamic-workflows";
import type { WorkflowEntrypoint } from "cloudflare:workers";
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";

/**
 * Routing metadata attached to every dynamic workflow instance.
 *
 * `bind(metadata)` stores this value on the instance payload so the
 * dispatcher can reload the tenant's code when the engine resumes. The
 * Workflows engine persists the payload, and tenant code can read it back
 * through `status()`. Never put secrets in it.
 */
export type DynamicWorkflowMetadata = Readonly<Record<string, unknown>>;

/** Phantom property used to recover a dispatcher's normalized definition. */
export const DYNAMIC_WORKFLOW_DEFINITION: unique symbol = Symbol.for(
    "cffn.dynamicWorkflow.definition"
);

/** Context passed to a dynamic workflow's `load` handler. */
export interface DynamicWorkflowLoadContext<Env, Metadata extends object> {
    /** The dispatcher's Worker execution context. */
    readonly ctx: ExecutionContext;
    /** The dispatcher's environment bindings. */
    readonly env: Env;
    /**
     * The metadata attached by `bind(metadata)` when the instance was
     * created.
     */
    readonly metadata: Readonly<Metadata>;
}

/**
 * A workflow body loaded at run time.
 *
 * A class compiled by `defineWorkflow` satisfies this shape, as does an
 * entrypoint returned by a Worker Loader stub. Use
 * {@link getDynamicWorkflowRunner} to type the stub form without a cast.
 */
export interface DynamicWorkflowRunner<Params = unknown, Output = unknown> {
    run(
        event: Readonly<WorkflowEvent<Params>>,
        step: WorkflowStep
    ): Output | Promise<Output>;
}

/** Options accepted by a dispatcher's `bind` method. */
export interface DynamicWorkflowBindOptions {
    /**
     * The dispatcher binding that points at the dynamic entrypoint.
     * Defaults to the definition's `bindingName`, then to `"WORKFLOWS"`.
     */
    readonly bindingName?: string;
}

/** A functional definition for the dispatcher side of Dynamic Workflows. */
export interface DynamicWorkflowDefinition<Env, Metadata extends object> {
    /**
     * Loads the tenant's workflow body for one `run()` call, including every
     * replay. Typically reads a Worker Loader stub and returns one of its
     * entrypoints.
     */
    readonly load: (
        context: DynamicWorkflowLoadContext<Env, Metadata>
    ) => DynamicWorkflowRunner | Promise<DynamicWorkflowRunner>;
    /**
     * Name of the Workflow binding declared on the dispatcher's env.
     * Defaults to `"WORKFLOWS"`.
     */
    readonly bindingName?: string;
}

/** The instance shape of a compiled dispatcher entrypoint. */
export interface DynamicWorkflowInstance<
    Env,
    Output = unknown,
> extends WorkflowEntrypoint<Env> {
    readonly run: (
        event: Readonly<WorkflowEvent<unknown>>,
        step: WorkflowStep
    ) => Promise<Awaited<Output>>;
}

/**
 * A compiled dispatcher entrypoint accepted by the Workflows export
 * boundary. Register it as the `class_name` of the dispatcher's Workflow
 * binding.
 */
export interface DynamicWorkflowEntrypointClass<
    Env,
    Metadata extends object,
    Output = unknown,
> {
    new (ctx: ExecutionContext, env: Env): DynamicWorkflowInstance<Env, Output>;
    readonly prototype: DynamicWorkflowInstance<Env, Output>;
    readonly [DYNAMIC_WORKFLOW_DEFINITION]?: DynamicWorkflowDefinition<
        Env,
        Metadata
    >;
}

/** The subset of a Worker Loader stub used to reach a tenant workflow. */
export interface DynamicWorkflowWorkerStub {
    getEntrypoint(name: string, options?: WorkerStubEntrypointOptions): unknown;
}

/**
 * The compiled dispatcher:
 * - `entrypoint` is the class to export and register as the Workflow
 *   `class_name`;
 * - `bind` produces the metadata-tagged Workflow binding to hand to a
 *   Dynamic Worker.
 */
export interface DynamicWorkflowDispatcher<
    Env,
    Metadata extends object,
    Output = unknown,
> {
    /** The entrypoint class for the dispatcher Worker's Workflow export. */
    readonly entrypoint: DynamicWorkflowEntrypointClass<Env, Metadata, Output>;
    /**
     * Wraps the dispatcher's Workflow binding so every `create()` carries the
     * given metadata back to `load`.
     */
    readonly bind: <Params = unknown>(
        metadata: Metadata,
        options?: DynamicWorkflowBindOptions
    ) => Workflow<Params>;
}

/** Call signatures for {@link defineDynamicWorkflow}. */
export interface DefineDynamicWorkflow {
    /**
     * Direct form. `Env` is inferred from an annotated `load` context and
     * otherwise defaults to `Cloudflare.Env`; `Metadata` defaults to
     * `DynamicWorkflowMetadata`.
     */
    <
        Env = Cloudflare.Env,
        Metadata extends object = DynamicWorkflowMetadata,
        Output = unknown,
    >(
        definition: DynamicWorkflowDefinition<Env, Metadata>
    ): DynamicWorkflowDispatcher<Env, Metadata, Output>;

    /**
     * Curried form. `defineDynamicWorkflow<Env, Metadata>()(definition)`
     * pins the environment and metadata before the loader is inferred.
     */
    <
        Env = Cloudflare.Env,
        Metadata extends object = DynamicWorkflowMetadata,
        Output = unknown,
    >(): (
        definition: DynamicWorkflowDefinition<Env, Metadata>
    ) => DynamicWorkflowDispatcher<Env, Metadata, Output>;
}

const assertDefinition = <Env, Metadata extends object>(
    definition: DynamicWorkflowDefinition<Env, Metadata>
): void => {
    if (typeof definition.load !== "function") {
        throw new TypeError(
            "cffn: a dynamic workflow definition requires a `load` function."
        );
    }

    if (
        definition.bindingName !== undefined &&
        (typeof definition.bindingName !== "string" ||
            definition.bindingName.length === 0)
    ) {
        throw new Error(
            "cffn: `bindingName` must be a non-empty string when provided."
        );
    }
};

const compileDynamicWorkflow = <Env, Metadata extends object, Output>(
    definition: DynamicWorkflowDefinition<Env, Metadata>
): DynamicWorkflowDispatcher<Env, Metadata, Output> => {
    assertDefinition(definition);

    const loadRunner = async ({
        env,
        ctx,
        metadata,
    }: LoadWorkflowRunnerContext<Env>): Promise<CloudflareWorkflowRunner> =>
        // The official runner type uses a structural event without
        // `workflowName`; cffn's native-typed runner accepts the same object
        // at run time, so this cast stays at the compile boundary.
        (await definition.load({
            ctx,
            env,
            metadata: metadata as Metadata,
        })) as unknown as CloudflareWorkflowRunner;

    const entrypoint = createDynamicWorkflowEntrypoint<Env>(
        loadRunner
    ) as unknown as DynamicWorkflowEntrypointClass<Env, Metadata, Output>;

    Object.defineProperty(entrypoint, DYNAMIC_WORKFLOW_DEFINITION, {
        configurable: true,
        value: definition,
    });

    const bind = <Params = unknown>(
        metadata: Metadata,
        options?: DynamicWorkflowBindOptions
    ): Workflow<Params> => {
        if (metadata === null || typeof metadata !== "object") {
            throw new Error(
                "cffn: dynamic workflow metadata must be an object."
            );
        }

        try {
            return wrapWorkflowBinding(metadata as DispatcherMetadata, {
                bindingName: options?.bindingName ?? definition.bindingName,
            });
        } catch (error) {
            throw new Error(
                'cffn: DynamicWorkflowBinding is not registered on `cloudflare:workers` exports. Add `export { DynamicWorkflowBinding } from "@cffn/cffn";` to the dispatcher module.',
                { cause: error }
            );
        }
    };

    return { entrypoint, bind };
};

const defineDynamicWorkflowImpl = (
    definition?: unknown
):
    | DynamicWorkflowDispatcher<unknown, object>
    | ((next: unknown) => DynamicWorkflowDispatcher<unknown, object>) => {
    if (definition === undefined) {
        return (next: unknown) =>
            compileDynamicWorkflow(
                next as DynamicWorkflowDefinition<unknown, object>
            );
    }

    return compileDynamicWorkflow(
        definition as DynamicWorkflowDefinition<unknown, object>
    );
};

/**
 * Defines the dispatcher side of a Cloudflare Dynamic Workflow.
 *
 * ```ts
 * export const Tenants = defineDynamicWorkflow<Env, { tenantId: string }>()({
 *     load: async ({ env, metadata }) => {
 *         const stub = env.LOADER.get(metadata.tenantId, async () => ({
 *             compatibilityDate: "2026-12-09",
 *             mainModule: "index.js",
 *             modules: { "index.js": await fetchTenantCode(metadata.tenantId) },
 *             env: { WORKFLOWS: Tenants.bind(metadata) },
 *         }));
 *
 *         return getDynamicWorkflowRunner(stub, "TenantWorkflow");
 *     },
 * });
 *
 * export const DynamicWorkflow = Tenants.entrypoint;
 * ```
 *
 * Export `DynamicWorkflowBinding` from the same module. The compiled class
 * delegates `run(event, step)` to the runner returned by `load`, after
 * removing the metadata envelope from the event payload. Tenant code sees
 * the user-facing params and a normal `WorkflowStep`.
 *
 * The Workflows engine persists the metadata on the instance payload; keep
 * secrets out of it.
 */
export const defineDynamicWorkflow =
    defineDynamicWorkflowImpl as unknown as DefineDynamicWorkflow;

/**
 * Types a Worker Loader entrypoint as a dynamic workflow runner.
 *
 * ```ts
 * const stub = env.LOADER.get(tenantId, loadCode);
 *
 * return getDynamicWorkflowRunner<OrderParams, OrderOutput>(
 *     stub,
 *     "TenantWorkflow"
 * );
 * ```
 *
 * This is a compile-time helper: it forwards `getEntrypoint(name, options)`
 * unchanged.
 */
export const getDynamicWorkflowRunner = <Params = unknown, Output = unknown>(
    stub: DynamicWorkflowWorkerStub,
    exportName: string,
    options?: WorkerStubEntrypointOptions
): DynamicWorkflowRunner<Params, Output> => {
    if (typeof exportName !== "string" || exportName.length === 0) {
        throw new Error(
            "cffn: a dynamic workflow export name must be a non-empty string."
        );
    }

    return stub.getEntrypoint(exportName, options) as DynamicWorkflowRunner<
        Params,
        Output
    >;
};
