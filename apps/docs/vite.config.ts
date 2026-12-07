import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { redact } from "@tanstack/redact/vite";
import react from "@vitejs/plugin-react";
import { fumadocsMdx } from "fumadocs-mdx/vite";
import { defineConfig } from "vite-plus";

export default defineConfig({
    environments: {
        ssr: {
            optimizeDeps: {
                include: [
                    "fumadocs-core/server",
                    "fumadocs-core/source/schema",
                    "fumadocs-mdx/runtime/macro",
                    "fumadocs-ui/components/dialog/search-default",
                    "lucide-react",
                ],
            },
        },
    },

    server: {
        port: 3000,
    },

    plugins: [
        cloudflare({ viteEnvironment: { name: "ssr" } }),
        fumadocsMdx(),
        tailwindcss(),
        tanstackStart(),
        react(),
        redact(),
    ],

    resolve: {
        tsconfigPaths: true,
        alias: {
            tslib: "tslib/tslib.es6.js",
        },
    },
});
