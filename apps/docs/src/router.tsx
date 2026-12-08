import {
    createRouter as createTanStackRouter,
    lazyRouteComponent,
} from "@tanstack/react-router";

import { routeTree } from "./routeTree.gen";

export const getRouter = () =>
    createTanStackRouter({
        routeTree,
        defaultPreload: "intent",
        scrollRestoration: true,
        defaultNotFoundComponent: lazyRouteComponent(
            async () => await import("@/components/not-found"),
            "NotFound"
        ),
    });
