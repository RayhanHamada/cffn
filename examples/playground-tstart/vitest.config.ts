import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

import { testReporting } from "../../test-reporting.ts";

export default defineConfig({
    plugins: [cloudflareTest({ config: true })],
    test: {
        ...testReporting,
    },
});
