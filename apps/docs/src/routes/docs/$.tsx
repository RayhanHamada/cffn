import { createFileRoute, notFound } from "@tanstack/react-router";

import { DocsRouteView, loadDocsPage, loadPageTree } from "@/lib/docs-page";
import { docs } from "@/lib/source";

const Page = () => <DocsRouteView data={Route.useLoaderData()} />;

export const Route = createFileRoute("/docs/$")({
    component: Page,
    loader: async ({ params }) => {
        const slugs = params._splat?.split("/").filter(Boolean) ?? [];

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
