import { createFileRoute, notFound } from "@tanstack/react-router";

import { DocsRouteView, loadDocsPage, loadPageTree } from "@/lib/docs-page";

const Page = () => <DocsRouteView data={Route.useLoaderData()} />;

export const Route = createFileRoute("/docs/")({
    component: Page,
    loader: async () => {
        const [data, { pageTree }] = await Promise.all([
            loadDocsPage({ data: [] }),
            loadPageTree(),
        ]);

        if (data === null) {
            // oxlint-disable-next-line typescript/only-throw-error -- TanStack Router signals not-found by throwing this object.
            throw notFound();
        }

        return { ...data, pageTree };
    },
    head: ({ loaderData }) => ({
        meta: loaderData
            ? [{ property: "og:image", content: loaderData.imageUrl }]
            : [],
    }),
});
