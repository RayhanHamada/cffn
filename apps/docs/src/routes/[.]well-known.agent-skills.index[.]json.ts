import { createFileRoute } from "@tanstack/react-router";

import { getSkillsIndex } from "@/lib/skills";

export const Route = createFileRoute("/.well-known/agent-skills/index.json")({
    server: {
        handlers: {
            GET: async () =>
                Response.json(await getSkillsIndex(), {
                    headers: { "cache-control": "public, max-age=3600" },
                }),
        },
    },
});
