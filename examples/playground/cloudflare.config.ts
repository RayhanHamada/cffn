import { bindings, defineConfig, exports } from "cf/config";

import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
    worker: {
        name: "playground",
        compatibilityDate: "2026-11-27",
        entrypoint,
        exports: {
            Counter: exports.durableObject({ storage: "sqlite" }),
            BareCounter: exports.durableObject({ storage: "sqlite" }),
            OrderWorkflow: exports.workflow({ name: "order-workflow" }),
            DynamicOrderWorkflow: exports.workflow({
                name: "dynamic-order-workflow",
            }),
        },
        env: {
            LOADER: bindings.workerLoader(),
            GREETING: bindings.text("hello from cffn"),
            WORKFLOWS: bindings.workflow({
                name: "dynamic-order-workflow",
                worker: "playground",
                exportName: "DynamicOrderWorkflow",
            }),
        },
    },
});
