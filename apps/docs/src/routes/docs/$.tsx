import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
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
import { getPageImageUrl, gitConfig } from "@/lib/shared";
import { docs, source } from "@/lib/source";

const serverLoader = createServerFn({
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

const Content = ({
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

const Page = () => {
    const data = Route.useLoaderData();

    return (
        <Suspense>
            <Content path={data.path} markdownUrl={data.markdownUrl} />
        </Suspense>
    );
};

export const Route = createFileRoute("/docs/$")({
    component: Page,
    loader: async ({ params }) => {
        const slugs = params._splat?.split("/") ?? [];
        const data = await serverLoader({ data: slugs });

        if (data === null) {
            // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router signals not-found by throwing this object.
            throw notFound();
        }

        await docs.getPage(data.path)?.preload();

        return data;
    },
    head: ({ loaderData }) => ({
        meta: loaderData
            ? [{ property: "og:image", content: loaderData.imageUrl }]
            : [],
    }),
});
