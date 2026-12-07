import { docsLlms } from "@/lib/source";

export const serveMarkdown = async ({ request }: { request: Request }) => {
    const markdown = await docsLlms.serve(new URL(request.url).pathname);

    return markdown ?? new Response(null, { status: 404 });
};
