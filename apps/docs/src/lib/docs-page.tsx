import { createServerFn } from "@tanstack/react-start";
import {
    DocsBody,
    DocsDescription,
    DocsPage,
    DocsTitle,
    MarkdownCopyButton,
    ViewOptionsPopover,
} from "fumadocs-ui/layouts/docs/page";
import { use } from "react";

import { useMDXComponents } from "@/components/mdx";
import { getPageImageUrl, gitConfig } from "@/lib/shared";
import { docs, source } from "@/lib/source";

export const loadDocsPage = createServerFn({
    method: "GET",
})
    .validator((slugs: string[]) => slugs)
    .handler(({ data: slugs }) => {
        const page = source.getPage(slugs);

        if (!page) {
            return null;
        }

        return {
            path: page.path,
            markdownUrl: `${page.url}.md`,
            imageUrl: getPageImageUrl(page).url,
        };
    });

export const DocsPageView = ({
    path,
    markdownUrl,
}: {
    path: string;
    markdownUrl: string;
}) => {
    const page = docs.getPage(path);

    if (!page) {
        throw new Error(`unknown page: ${path}`);
    }

    const { toc } = use(page.load());
    const Body = page.body;

    return (
        <DocsPage toc={toc}>
            <DocsTitle>{page.title}</DocsTitle>
            <DocsDescription>{page.description}</DocsDescription>
            <div className="-mt-4 flex flex-row items-center gap-2 border-b pb-6">
                <MarkdownCopyButton markdownUrl={markdownUrl} />
                <ViewOptionsPopover
                    markdownUrl={markdownUrl}
                    githubUrl={`https://github.com/${gitConfig.user}/${gitConfig.repo}/blob/${gitConfig.branch}/content/docs/${encodeURI(path)}`}
                />
            </div>
            <DocsBody>
                <Body components={useMDXComponents()} />
            </DocsBody>
        </DocsPage>
    );
};
