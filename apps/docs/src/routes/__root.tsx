import {
    createRootRoute,
    HeadContent,
    Outlet,
    Scripts,
} from "@tanstack/react-router";
import { RootProvider } from "fumadocs-ui/provider/tanstack";

import appCss from "@/styles/app.css?url";

const RootComponent = () => (
    <html lang="en" suppressHydrationWarning>
        <head>
            <HeadContent />
        </head>
        <body className="flex min-h-screen flex-col">
            <RootProvider>
                <Outlet />
            </RootProvider>
            <Scripts />
        </body>
    </html>
);

export const Route = createRootRoute({
    head: () => ({
        meta: [
            {
                charSet: "utf-8",
            },
            {
                name: "viewport",
                content: "width=device-width, initial-scale=1",
            },
            {
                title: "cffn docs",
            },
            {
                name: "theme-color",
                content: "#ea580c",
            },
        ],
        links: [
            { rel: "stylesheet", href: appCss },
            {
                rel: "icon",
                href: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%23f97316'/%3E%3Cstop offset='1' stop-color='%23c2410c'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='64' height='64' rx='16' fill='url(%23g)'/%3E%3Ctext x='32' y='46' font-family='ui-monospace,monospace' font-size='38' font-weight='700' fill='white' text-anchor='middle'%3Ec%3C/text%3E%3C/svg%3E",
            },
        ],
    }),
    component: RootComponent,
});
