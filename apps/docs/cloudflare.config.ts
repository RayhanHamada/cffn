import { defineConfig } from "cf/config";

export default defineConfig({
    worker: {
        name: "cffn",
        compatibilityDate: "2026-12-07",
        entrypoint: "@tanstack/react-start/server-entry",
    },
});
