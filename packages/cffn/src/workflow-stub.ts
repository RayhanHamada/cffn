import type {
    AnyWorkflowClass,
    WorkflowClassOutput,
    WorkflowClassParams,
} from "./workflow.ts";

/**
 * The status snapshot returned by a typed workflow handle.
 *
 * Matches the runtime `WorkflowInstance.status()` shape, but `output` is typed
 * with the workflow's declared result instead of `unknown`.
 */
export interface WorkflowStubStatus<Output> extends Omit<
    Awaited<ReturnType<WorkflowInstance["status"]>>,
    "output"
> {
    /** The completed output, typed from the workflow definition. */
    readonly output?: Output;
}

/**
 * A typed handle to one Workflow instance.
 *
 * Identical to the runtime handle; only `status().output` gains a type.
 */
export interface WorkflowStubInstance<Output> extends Omit<
    WorkflowInstance,
    "status"
> {
    /** Returns the instance status with a typed output. */
    readonly status: () => Promise<WorkflowStubStatus<Output>>;
}

/** Result of the object-form `createBatch`, with typed instance handles. */
export interface WorkflowStubBatchCreateResult<Output> extends Omit<
    WorkflowBatchCreateResult,
    "created"
> {
    /** Handles for the instances that were created. */
    readonly created: WorkflowStubInstance<Output>[];
}

/** Both `createBatch` call forms, with typed instance handles. */
export interface WorkflowStubCreateBatch<Params, Output> {
    /** Creates up to 100 instances from shared options. */
    (
        options: WorkflowBatchCreateOptions<Params>
    ): Promise<WorkflowStubBatchCreateResult<Output>>;
    /** @deprecated Pass an object with an `instances` array instead. */
    (
        batch: WorkflowInstanceCreateOptions<Params>[]
    ): Promise<WorkflowStubInstance<Output>[]>;
}

/**
 * The client-side surface of a Workflow binding.
 *
 * `create` and `get` return handles whose `status().output` is typed from the
 * compiled workflow class.
 */
export interface WorkflowStub<Params, Output> {
    /** Returns a handle to an existing instance. */
    readonly get: (id: string) => Promise<WorkflowStubInstance<Output>>;
    /** Starts a new instance with typed `params`. */
    readonly create: (
        options?: WorkflowInstanceCreateOptions<Params>
    ) => Promise<WorkflowStubInstance<Output>>;
    /** Starts up to 100 instances with typed `params`. */
    readonly createBatch: WorkflowStubCreateBatch<Params, Output>;
    /** Deletes up to 100 instances by ID. */
    readonly deleteBatch: (
        instanceIds: string[]
    ) => Promise<WorkflowBatchDeleteResult>;
}

/** Call signatures for {@link getWorkflowStub}. */
export interface GetWorkflowStub {
    /**
     * Returns a typed workflow client for a compiled class.
     *
     * Params and output are read from the class, so an untyped generated
     * binding still produces typed `create` and `status().output`.
     *
     * ```ts
     * const orders = getWorkflowStub(OrderWorkflow, env.ORDER_WORKFLOW);
     * const instance = await orders.create({
     *     id: "order-1",
     *     params: { orderId: "order-1", amount: 25 },
     * });
     * const { output } = await instance.status();
     * ```
     */
    <Class extends AnyWorkflowClass>(
        workflowClass: Class,
        binding: Workflow<WorkflowClassParams<Class>>
    ): WorkflowStub<WorkflowClassParams<Class>, WorkflowClassOutput<Class>>;

    /**
     * Returns a typed workflow client from the binding alone.
     *
     * Params are inferred from the binding; the output stays `unknown` because
     * a binding does not carry the workflow class. Use the class form to type
     * `status().output`.
     */
    <Params>(binding: Workflow<Params>): WorkflowStub<Params, unknown>;
}

const getWorkflowStubImpl = (
    first: unknown,
    second?: unknown
): WorkflowStub<unknown, unknown> => {
    const binding = typeof first === "function" ? second : first;

    // The binding already exposes the runtime methods; only its static type
    // changes. Avoid wrapping so identity and `this` behavior are preserved.
    return binding as WorkflowStub<unknown, unknown>;
};

/**
 * Returns a strongly typed client for a Workflow binding.
 *
 * ```ts
 * const orders = getWorkflowStub(OrderWorkflow, env.ORDER_WORKFLOW);
 *
 * const instance = await orders.create({
 *     id: "order-1",
 *     params: { orderId: "order-1", amount: 25 },
 * });
 *
 * const { output } = await instance.status();
 * ```
 *
 * The getter does not resolve instance IDs; use `create`, `get`, or
 * `createBatch` on the returned client. Passing the class is a compile-time
 * assertion only: point the getter at the binding that is declared for that
 * workflow.
 */
export const getWorkflowStub =
    getWorkflowStubImpl as unknown as GetWorkflowStub;
