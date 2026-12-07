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
