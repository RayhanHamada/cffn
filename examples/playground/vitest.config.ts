import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

import { testReporting } from "../../test-reporting.ts";

export default defineConfig({
    plugins: [
        cloudflareTest({
            config: true,
            miniflare: {
                workflows: {
                    DYNAMIC_ORDER_WORKFLOW: {
                        name: "dynamic-order-workflow",
                        className: "DynamicOrderWorkflow",
                    },
                    ORDER_WORKFLOW: {
                        name: "order-workflow",
                        className: "OrderWorkflow",
                    },
                },
            },
        }),
    ],
    test: {
        ...testReporting,
    },
});
