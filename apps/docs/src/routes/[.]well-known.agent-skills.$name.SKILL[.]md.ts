import { createFileRoute } from "@tanstack/react-router";

import { SKILL_SOURCES } from "@/lib/skills";

export const Route = createFileRoute(
    "/.well-known/agent-skills/$name/SKILL.md"
)({
    server: {
        handlers: {
            GET: ({ params }) => {
                const source = SKILL_SOURCES.get(params.name);

                if (source === undefined) {
                    return new Response(null, { status: 404 });
                }

                return new Response(source, {
                    headers: {
                        "cache-control": "public, max-age=3600",
                        "content-type": "text/markdown; charset=utf-8",
                    },
                });
            },
        },
    },
});
