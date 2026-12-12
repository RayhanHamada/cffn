import { fileURLToPath } from "node:url";

import { defineConfig } from "vite-plus";

import { testReporting } from "../../test-reporting.ts";

/**
 * Vitest cannot resolve the Workers platform module, so tests run against a
 * minimal constructor shim. Production builds keep `cloudflare:workers`
 * external and resolve it from the Workers runtime.
 */
const cloudflareWorkersShim = fileURLToPath(
    new URL("test/cloudflare-workers-shim.ts", import.meta.url).href
);

export default defineConfig({
    pack: {
        entry: ["src/index.ts", "src/dynamic-workflows.ts"],
        deps: {
            neverBundle: ["cloudflare:workers"],
            resolveDepSubpath: true,
        },
        dts: { generator: "tsrs" },
    },
    test: {
        ...testReporting,
        alias: {
            "cloudflare:workers": cloudflareWorkersShim,
        },
        server: {
            deps: {
                inline: ["@cloudflare/dynamic-workflows"],
            },
        },
    },
});
