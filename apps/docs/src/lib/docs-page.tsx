import { createServerFn } from "@tanstack/react-start";
import { useFumadocsLoader } from "fumadocs-core/source/client";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import {
    DocsBody,
    DocsDescription,
    DocsPage,
    DocsTitle,
    MarkdownCopyButton,
    ViewOptionsPopover,
} from "fumadocs-ui/layouts/docs/page";
import { Suspense, use } from "react";

import { useMDXComponents } from "@/components/mdx";
import { baseOptions } from "@/lib/layout.shared";
import { getPageImageUrl, gitConfig } from "@/lib/shared";
import { docs, source } from "@/lib/source";

export const loadPageTree = createServerFn({
    method: "GET",
}).handler(async () => {
    const pageTree = source.getPageTree();

    return { pageTree: await source.serializePageTree(pageTree) };
});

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

interface DocsRouteData {
    readonly markdownUrl: string;
    readonly pageTree: Parameters<typeof DocsLayout>[0]["tree"];
    readonly path: string;
}

export const DocsRouteView = ({ data }: { readonly data: DocsRouteData }) => {
    const { pageTree } = useFumadocsLoader(data);

    return (
        <DocsLayout {...baseOptions()} tree={pageTree}>
            <Suspense>
                <DocsPageView path={data.path} markdownUrl={data.markdownUrl} />
            </Suspense>
        </DocsLayout>
    );
};
