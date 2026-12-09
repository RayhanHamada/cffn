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
            COUNTER: bindings.durableObject({
                worker: "playground",
                exportName: "Counter",
            }),
            BARE_COUNTER: bindings.durableObject({
                worker: "playground",
                exportName: "BareCounter",
            }),
            ORDER_WORKFLOW: bindings.workflow({
                name: "order-workflow",
                worker: "playground",
                exportName: "OrderWorkflow",
            }),
            WORKFLOWS: bindings.workflow({
                name: "dynamic-order-workflow",
                worker: "playground",
                exportName: "DynamicOrderWorkflow",
            }),
            LOADER: bindings.workerLoader(),
            GREETING: bindings.text("hello from cffn"),
        },
    },
});
