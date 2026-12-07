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
        },
    },
});
