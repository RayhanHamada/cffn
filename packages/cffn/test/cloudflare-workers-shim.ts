/* oxlint-disable eslint/max-classes-per-file, eslint/class-methods-use-this -- One shim module mirrors the two cloudflare:workers classes. */
import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";

/**
 * Minimal runtime stand-in for `cloudflare:workers` used by the package's
 * Vitest suite. Real Workers deployments resolve the platform module.
 */
export class DurableObject<Env = unknown> {
    protected ctx: DurableObjectState;
    protected env: Env;

    constructor(ctx: DurableObjectState, env: Env) {
        this.ctx = ctx;
        this.env = env;
    }
}

// oxlint-disable-next-line typescript/no-extraneous-class -- Minimal stand-in for the runtime RPC base class.
export class RpcTarget {}

export const exports: Record<string, unknown> = {};

export class WorkerEntrypoint<Env = unknown, Props = unknown> {
    protected ctx: ExecutionContext & { props: Props };
    protected env: Env;

    constructor(ctx: ExecutionContext & { props: Props }, env: Env) {
        this.ctx = ctx;
        this.env = env;
    }
}

export class WorkflowEntrypoint<Env = unknown, Params = unknown> {
    protected ctx: ExecutionContext;
    protected env: Env;

    constructor(ctx: ExecutionContext, env: Env) {
        this.ctx = ctx;
        this.env = env;
    }

    async run(
        _event: Readonly<WorkflowEvent<Params>>,
        _step: WorkflowStep
    ): Promise<unknown> {
        throw new Error("not implemented");
    }
}
