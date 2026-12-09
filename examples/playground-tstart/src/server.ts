import { handlers } from "@cffn/cffn";
import serverEntry from "@tanstack/react-start/server-entry";

/**
 * The Worker entry. `handlers` types the default export, and the named
 * exports are the classes declared in `cloudflare.config.ts`.
 */
export default handlers({ fetch: serverEntry.fetch });

export { Counter, OrderWorkflow } from "./do.server.ts";
