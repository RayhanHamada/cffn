import ultracite from "ultracite/oxfmt";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import drizzle from "ultracite/oxlint/drizzle";
import landmines from "ultracite/oxlint/landmines";
import playwright from "ultracite/oxlint/playwright";
import react from "ultracite/oxlint/react";
import shadcn from "ultracite/oxlint/shadcn";
import tanstack from "ultracite/oxlint/tanstack";
import vitest from "ultracite/oxlint/vitest";
import { defineConfig } from "vite-plus";

const ADDITIONAL_IGNORE_PATTERNS: string[] = [];

export default defineConfig({
    staged: {
        "*": "vp check --fix",
    },

    fmt: {
        ...ultracite,
        ignorePatterns: [
            ...ultracite.ignorePatterns,
            ...ADDITIONAL_IGNORE_PATTERNS,
        ],
        tabWidth: 4,
    },

    lint: {
        ignorePatterns: [...core.ignorePatterns, ...ADDITIONAL_IGNORE_PATTERNS],
        env: core.env,
        extends: [
            core,
            react,
            tanstack,
            vitest,
            playwright,
            drizzle,
            shadcn,
            landmines,
            antiSlop,
        ],
        jsPlugins: [
            {
                name: "vite-plus",
                specifier: "vite-plus/oxlint-plugin",
            },
            ...shadcn.jsPlugins,
            ...landmines.jsPlugins,
        ],
        options: {
            typeAware: true,
            typeCheck: true,
        },

        rules: {
            "vite-plus/prefer-vite-plus-imports": "error",
            "func-style": "off",
        },
    },

    run: {
        cache: true,
    },

    pack: {
        dts: {
            generator: "tsrs",
        },
    },
});
