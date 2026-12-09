import { createFileRoute, useLoaderData } from "@tanstack/react-router";
import { useState } from "react";

import {
    incrementCounter,
    readCounter,
    readOrder,
    startOrder,
} from "../functions.ts";

interface OrderView {
    readonly id: string;
    readonly status: string;
    readonly receipt: string | null;
}

const Home = () => {
    const initialCounter = useLoaderData({ from: "/" });
    const [counter, setCounter] = useState(initialCounter);
    const [order, setOrder] = useState<OrderView | null>(null);
    const [amount, setAmount] = useState("10");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const run = async (action: () => Promise<void>) => {
        setBusy(true);
        setError(null);

        try {
            await action();
        } catch (error_) {
            setError(
                error_ instanceof Error ? error_.message : "Request failed"
            );
        }

        setBusy(false);
    };

    const increment = async (by: number) => {
        await run(async () => {
            setCounter(await incrementCounter({ data: by }));
        });
    };

    const start = async () => {
        await run(async () => {
            const result = await startOrder({ data: Number(amount) });

            setOrder({
                id: result.id,
                status: result.status,
                receipt: result.output?.receipt ?? null,
            });
        });
    };

    const refresh = async () => {
        if (order === null) {
            return;
        }

        await run(async () => {
            const result = await readOrder({ data: order.id });

            setOrder({
                id: result.id,
                status: result.status,
                receipt: result.output?.receipt ?? null,
            });
        });
    };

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
                    <p>
                        hits {counter.hits} · total {counter.total}
                    </p>
                    <div>
                        <button
                            disabled={busy}
                            onClick={() => {
                                void increment(1);
                            }}
                            type="button"
                        >
                            +1
                        </button>
                        <button
                            disabled={busy}
                            onClick={() => {
                                void increment(5);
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
                            disabled={busy}
                            onClick={() => {
                                void start();
                            }}
                            type="button"
                        >
                            Start order
                        </button>
                    </div>
                    <p>
                        {order === null
                            ? "No order yet."
                            : `${order.status} · ${order.receipt ?? "no output"}`}
                    </p>
                    <button
                        disabled={busy || order === null}
                        onClick={() => {
                            void refresh();
                        }}
                        type="button"
                    >
                        Refresh status
                    </button>
                </section>
            </div>

            {error === null ? null : <p role="alert">{error}</p>}
        </main>
    );
};

export const Route = createFileRoute("/")({
    loader: async () => await readCounter(),
    component: Home,
});
