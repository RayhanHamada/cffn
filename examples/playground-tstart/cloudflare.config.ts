import { defineConfig, exports } from "cf/config";

import * as entrypoint from "./src/server.ts" with { type: "cf-worker" };

export default defineConfig({
    worker: {
        name: "playground-tstart",
        compatibilityDate: "2026-12-07",
        entrypoint,
        exports: {
            Counter: exports.durableObject({ storage: "sqlite" }),
            OrderWorkflow: exports.workflow({ name: "order-workflow" }),
        },
    },
});
