import {
    useMutation,
    useQuery,
    useQueryClient,
    useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { incrementCounter, startOrder } from "../functions.ts";
import { counterQuery, orderQuery } from "../queries.ts";

const Home = () => {
    const queryClient = useQueryClient();
    const { data: counter } = useSuspenseQuery(counterQuery);
    const [orderId, setOrderId] = useState<string | null>(null);
    const [amount, setAmount] = useState("10");

    const order = useQuery({
        ...orderQuery(orderId ?? ""),
        enabled: orderId !== null,
    });

    const increment = useMutation({
        mutationFn: async (by: number) => await incrementCounter({ data: by }),
        scope: { id: "counter" },
        onMutate: async (by) => {
            await queryClient.cancelQueries({
                queryKey: counterQuery.queryKey,
            });

            const previous = queryClient.getQueryData(counterQuery.queryKey);

            if (previous !== undefined) {
                queryClient.setQueryData(counterQuery.queryKey, {
                    hits: previous.hits + by,
                    total: previous.total + by,
                });
            }

            return { previous };
        },
        onError: (_error, _by, context) => {
            if (context?.previous !== undefined) {
                queryClient.setQueryData(
                    counterQuery.queryKey,
                    context.previous
                );
            }
        },
        onSuccess: (data) => {
            queryClient.setQueryData(counterQuery.queryKey, data);
        },
    });

    const start = useMutation({
        mutationFn: async () => await startOrder({ data: Number(amount) }),
        onSuccess: (data) => {
            queryClient.setQueryData(orderQuery(data.id).queryKey, data);
            setOrderId(data.id);
        },
    });

    let orderText = "No order yet.";

    if (start.isPending) {
        orderText = "Starting...";
    } else if (orderId !== null) {
        orderText =
            order.data === undefined
                ? "Loading status..."
                : `${order.data.status} · ${order.data.output?.receipt ?? "no output"}`;
    }

    const error = increment.error ?? start.error ?? order.error;

    return (
        <main>
            <h1>cffn on TanStack Start</h1>
            <p>
                One Durable Object, one Workflow, called from typed server
                functions.
            </p>

            <div>
                <section>
                    <h2>Durable Object</h2>
                    <p aria-live="polite">
                        hits {counter.hits} · total {counter.total}
                    </p>
                    <div>
                        <button
                            aria-busy={increment.isPending}
                            onClick={() => {
                                increment.mutate(1);
                            }}
                            type="button"
                        >
                            +1
                        </button>
                        <button
                            aria-busy={increment.isPending}
                            onClick={() => {
                                increment.mutate(5);
                            }}
                            type="button"
                        >
                            +5
                        </button>
                    </div>
                </section>

                <section>
                    <h2>Workflow</h2>
                    <div>
                        <input
                            aria-label="Amount"
                            min={1}
                            onChange={(event) => {
                                setAmount(event.target.value);
                            }}
                            type="number"
                            value={amount}
                        />
                        <button
                            disabled={start.isPending}
                            onClick={() => {
                                start.mutate();
                            }}
                            type="button"
                        >
                            {start.isPending ? "Starting..." : "Start order"}
                        </button>
                    </div>
                    <p aria-live="polite">{orderText}</p>
                </section>
            </div>

            {error === null ? null : <p role="alert">{error.message}</p>}
        </main>
    );
};

export const Route = createFileRoute("/")({
    loader: async ({ context }) =>
        await context.queryClient.query({
            ...counterQuery,
            staleTime: "static",
        }),
    component: Home,
});
