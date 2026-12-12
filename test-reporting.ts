import type { TestUserConfig } from "vite-plus";

const isGitHubActions = process.env.GITHUB_ACTIONS === "true";

export const testReporting = {
    outputFile: { junit: "test-report.junit.xml" },
    reporters: isGitHubActions
        ? ["default", "github-actions", "junit"]
        : ["default"],
} satisfies TestUserConfig;
