import { env } from "cloudflare:workers";

import type { OrderParams } from "../src/order-workflow.ts";

interface TestWorkflowBindings {
    readonly DYNAMIC_ORDER_WORKFLOW: Workflow;
    readonly ORDER_WORKFLOW: Workflow<OrderParams>;
}

// SAFETY: `miniflare.workflows` binds these Workflows in the test runtime; the Worker's production env does not declare them.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the test bindings exist at runtime only.
export const testEnv = env as typeof env & TestWorkflowBindings;
