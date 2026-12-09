/* oxlint-disable typescript/no-unsafe-argument, typescript/no-unsafe-assignment, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/no-unsafe-return -- Worker Loader runs this source string with a runtime-provided env and event. */
import { WorkflowEntrypoint } from "cloudflare:workers";

/**
 * Tenant workflow code loaded at run time by Worker Loader.
 *
 * The module only uses platform APIs, so the source string can be passed to
 * `env.LOADER.get()` without a build step. The dispatcher supplies
 * `TENANT_ID` through the loaded worker's `env`.
 */
export class TenantWorkflow extends WorkflowEntrypoint {
    async run(event, step) {
        const { amount, orderId } = event.payload;

        const receipt = await step.do("charge", () => {
            if (!(amount > 0)) {
                throw new Error("amount must be positive");
            }

            return `receipt:${amount}:${orderId}`;
        });

        return { tenantId: this.env.TENANT_ID, orderId, receipt };
    }
}
