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
import { defineProject } from "vite-plus";

const ADDITIONAL_IGNORE_PATTERNS: string[] = [
    "**/*.md",
    "apps/docs/content/docs/skills/cffn-*.mdx",
];

export default defineProject({
    test: {
        projects: ["packages/*", "examples/*", "apps/*"],
    },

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
        ignorePatterns: [
            ...core.ignorePatterns,
            ...ADDITIONAL_IGNORE_PATTERNS,
            "**/.cloudflare/**",
        ],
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

        overrides: [
            {
                files: ["packages/cffn/**"],
                rules: {
                    "anti-slop/no-chained-type-assertions": "off",
                    "anti-slop/no-known-value-widening": "off",
                    "anti-slop/no-object-parameters": "off",
                    "anti-slop/no-runtime-typeof": "off",
                    "anti-slop/no-unsafe-dictionary-type": "off",
                    "anti-slop/no-unknown-parameters": "off",
                    "anti-slop/no-unknown-returns": "off",
                    "anti-slop/require-safety-comment-for-type-assertion":
                        "off",
                    "eslint/require-await": "off",
                    "eslint/no-plusplus": "off",
                    "eslint/no-duplicate-imports": "off",
                    "eslint/no-empty-function": "off",
                    "import/consistent-type-specifier-style": "off",
                    "import/no-duplicates": "off",
                    "landmines-style/no-comments": "off",
                    "landmines-types/no-explicit-return-types": "off",
                    "node/callback-return": "off",
                    "promise/prefer-await-to-callbacks": "off",
                    "typescript/no-invalid-void-type": "off",
                    "typescript/no-unsafe-call": "off",
                    "typescript/no-unsafe-class-instance-assignment": "off",
                    "typescript/no-unsafe-type-assertion": "off",
                    "eslint/no-new": "off",
                    "landmines-testing/no-flake-masking": "off",
                    "unicorn/consistent-function-scoping": "off",
                    "unicorn/no-useless-promise-resolve-reject": "off",
                    "vitest/max-expects": "off",
                    "vitest/require-mock-type-parameters": "off",
                },
            },
        ],
    },

    run: {
        cache: true,
    },
});
