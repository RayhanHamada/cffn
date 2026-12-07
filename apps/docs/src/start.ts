import { redirect } from "@tanstack/react-router";
import {
    createCsrfMiddleware,
    createMiddleware,
    createStart,
} from "@tanstack/react-start";
import { isMarkdownPreferred } from "fumadocs-core/negotiation";

import { docsRoute } from "@/lib/shared";
import { docsLlms } from "@/lib/source";

const markdownFilePattern = /\.(?:md|txt)$/u;

const csrfMiddleware = createCsrfMiddleware({
    filter: (ctx) => ctx.handlerType === "serverFn",
});

const llmMiddleware = createMiddleware().server(async ({ next, request }) => {
    const url = new URL(request.url);

    if (!url.pathname.startsWith(docsRoute)) {
        return await next();
    }

    if (markdownFilePattern.test(url.pathname)) {
        return (
            (await docsLlms.serve(url.pathname)) ??
            new Response(null, { status: 404 })
        );
    }

    if (isMarkdownPreferred(request)) {
        url.pathname += ".md";

        return redirect({ href: url.href, headers: { Vary: "Accept" } });
    }

    return await next();
});

export const startInstance = createStart(() => ({
    requestMiddleware: [csrfMiddleware, llmMiddleware],
}));
