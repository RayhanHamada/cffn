import type { QueryClient } from "@tanstack/react-query";
import {
    createRootRouteWithContext,
    HeadContent,
    Outlet,
    Scripts,
} from "@tanstack/react-router";

import appCss from "../styles/app.css?url";

const RootComponent = () => (
    <html lang="en">
        <head>
            <HeadContent />
        </head>
        <body>
            <Outlet />
            <Scripts />
        </body>
    </html>
);

export const Route = createRootRouteWithContext<{
    readonly queryClient: QueryClient;
}>()({
    head: () => ({
        meta: [
            { charSet: "utf-8" },
            {
                name: "viewport",
                content: "width=device-width, initial-scale=1",
            },
            { title: "cffn on TanStack Start" },
        ],
        links: [{ rel: "stylesheet", href: appCss }],
    }),
    component: RootComponent,
});
