import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";

import { appName, gitConfig } from "./shared";

export const baseOptions = () =>
    ({
        nav: {
            title: appName,
        },
        githubUrl: `https://github.com/${gitConfig.user}/${gitConfig.repo}`,
        links: [
            {
                type: "main",
                text: "Skills",
                url: "/docs/skills",
                active: "nested-url",
            },
        ],
    }) satisfies BaseLayoutProps;
