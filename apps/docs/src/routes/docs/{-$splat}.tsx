import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useFumadocsLoader } from "fumadocs-core/source/client";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { Suspense } from "react";

import { DocsPageView, loadDocsPage } from "@/lib/docs-page";
import { baseOptions } from "@/lib/layout.shared";
import { docs, source } from "@/lib/source";

const loadPageTree = createServerFn({
    method: "GET",
}).handler(async () => ({
    pageTree: await source.serializePageTree(source.getPageTree()),
}));

const Page = () => {
    const data = Route.useLoaderData();
    const { pageTree } = useFumadocsLoader(data);

    return (
        <DocsLayout {...baseOptions()} tree={pageTree}>
            <Suspense>
                <DocsPageView path={data.path} markdownUrl={data.markdownUrl} />
            </Suspense>
        </DocsLayout>
    );
};

export const Route = createFileRoute("/docs/{-$splat}")({
    component: Page,
    loader: async ({ params }) => {
        const slugs = params.splat?.split("/").filter(Boolean) ?? [];

        const [data, { pageTree }] = await Promise.all([
            loadDocsPage({ data: slugs }),
            loadPageTree(),
        ]);

        if (data === null) {
            // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router signals not-found by throwing this object.
            throw notFound();
        }

        await docs.getPage(data.path)?.preload();

        return { ...data, pageTree };
    },
    head: ({ loaderData }) => ({
        meta: loaderData
            ? [{ property: "og:image", content: loaderData.imageUrl }]
            : [],
    }),
});
