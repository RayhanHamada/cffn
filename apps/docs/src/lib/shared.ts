import { createGetUrl } from "fumadocs-core/source";

export const appName = "cffn";
export const docsRoute = "/docs";
export const docsImageRoute = "/og/docs";

export const gitConfig = {
    user: "RayhanHamada",
    repo: "cffn",
    branch: "main",
};

const getImageUrl = createGetUrl(docsImageRoute);

export const getPageImageUrl = (page: { slugs: string[]; locale?: string }) => {
    const segments = [...page.slugs, "image.webp"];

    return { segments, url: getImageUrl(segments, page.locale) };
};
