import {
    defineDynamicWorkflow,
    getDynamicWorkflowRunner,
} from "@cffn/cffn/dynamic-workflows";

// oxlint-disable-next-line import/default -- Vite's ?raw virtual module exports a string.
import tenantSource from "./tenant-workflow.js?raw";

/** Payload used to start one tenant order. */
export interface DynamicOrderParams {
    readonly orderId: string;
    readonly amount: number;
}

export interface DynamicOrderOutput {
    readonly tenantId: string;
    readonly orderId: string;
    readonly receipt: string;
}

interface TenantMetadata {
    readonly tenantId: string;
}

const createTenantStub = (env: Env, tenantId: string) =>
    env.LOADER.get(`tenant-${tenantId}`, () => ({
        compatibilityDate: "2026-11-27",
        mainModule: "index.js",
        modules: { "index.js": tenantSource },
        env: { TENANT_ID: tenantId },
    }));

/**
 * A dispatcher that delegates every run to tenant code loaded by Worker
 * Loader. `metadata` is stored on the instance payload, so the same tenant
 * module is loaded again after hibernation or a restart.
 */
export const DynamicOrders = defineDynamicWorkflow<Env, TenantMetadata>()({
    load: ({ env, metadata }) => {
        const stub = createTenantStub(env, metadata.tenantId);

        return getDynamicWorkflowRunner<DynamicOrderParams, DynamicOrderOutput>(
            stub,
            "TenantWorkflow"
        );
    },
});

export const DynamicOrderWorkflow = DynamicOrders.entrypoint;

/** Returns the metadata-tagged binding for one tenant. */
export const getTenantWorkflows = (tenantId: string) =>
    DynamicOrders.bind<DynamicOrderParams>({ tenantId });
