import { queryOptions } from "@tanstack/react-query";

import { readCounter, readOrder } from "./functions.ts";

const ACTIVE_WORKFLOW_STATUSES = {
    queued: true,
    running: true,
    waiting: true,
    paused: true,
    waitingForPause: true,
} as const;

/** Prefetched by the route loader and kept fresh by optimistic mutations. */
export const counterQuery = queryOptions({
    queryKey: ["counter", "global"] as const,
    queryFn: async () => await readCounter(),
    staleTime: 30_000,
});

/** Polls only while the Workflow is still doing work. */
export const orderQuery = (id: string) =>
    queryOptions({
        queryKey: ["order", id] as const,
        queryFn: async () => await readOrder({ data: id }),
        refetchInterval: (query) => {
            const status = query.state.data?.status;

            return status !== undefined &&
                Object.hasOwn(ACTIVE_WORKFLOW_STATUSES, status)
                ? 1000
                : false;
        },
    });
