import { defineConfig } from "cf/config";

export default defineConfig({
    worker: {
        name: "cffn-docs",
        compatibilityDate: "2026-12-07",
        entrypoint: "@tanstack/react-start/server-entry",
    },
});
