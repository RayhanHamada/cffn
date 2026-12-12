/**
 * The status snapshot returned by a typed workflow client.
 *
 * Matches the runtime `WorkflowInstance.status()` shape, but `output` is typed
 * with the workflow's declared result instead of `unknown`.
 */
export interface WorkflowClientStatus<Output> extends Omit<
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
export interface WorkflowClientInstance<Output> extends Omit<
    WorkflowInstance,
    "status"
> {
    /** Returns the instance status with a typed output. */
    readonly status: () => Promise<WorkflowClientStatus<Output>>;
}

/** Result of the object-form `createBatch`, with typed instance handles. */
export interface WorkflowClientBatchCreateResult<Output> extends Omit<
    WorkflowBatchCreateResult,
    "created"
> {
    /** Handles for the instances that were created. */
    readonly created: WorkflowClientInstance<Output>[];
}

/** Both `createBatch` call forms, with typed instance handles. */
export interface WorkflowClientCreateBatch<Params, Output> {
    /** Creates up to 100 instances from shared options. */
    (
        options: WorkflowBatchCreateOptions<Params>
    ): Promise<WorkflowClientBatchCreateResult<Output>>;
    /** @deprecated Pass an object with an `instances` array instead. */
    (
        batch: WorkflowInstanceCreateOptions<Params>[]
    ): Promise<WorkflowClientInstance<Output>[]>;
}

/**
 * The client-side surface of a Workflow binding.
 *
 * `create` and `get` return handles whose `status().output` is typed from the
 * compiled workflow class. Every other binding method is inherited from
 * `Workflow`.
 */
export type WorkflowClient<Params, Output> = Omit<
    Workflow<Params>,
    "create" | "createBatch" | "get"
> & {
    /** Returns a handle to an existing instance. */
    readonly get: (id: string) => Promise<WorkflowClientInstance<Output>>;
    /** Starts a new instance with typed `params`. */
    readonly create: (
        options?: WorkflowInstanceCreateOptions<Params>
    ) => Promise<WorkflowClientInstance<Output>>;
    /** Starts up to 100 instances with typed `params`. */
    readonly createBatch: WorkflowClientCreateBatch<Params, Output>;
};
