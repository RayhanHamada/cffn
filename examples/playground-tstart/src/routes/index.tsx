import {
    useMutation,
    useQuery,
    useQueryClient,
    useSuspenseQuery,
} from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";

import { incrementCounter, startOrder } from "../functions.ts";
import { counterQuery, orderQuery } from "../queries.ts";
import type { WorkflowLog } from "../types.ts";

const STATUS_STYLES: Record<InstanceStatus["status"] | "idle", string> = {
    idle: "border-line bg-surface-raised text-muted",
    queued: "border-warning/30 bg-warning/10 text-warning",
    running: "border-primary/30 bg-primary/10 text-primary",
    waiting: "border-warning/30 bg-warning/10 text-warning",
    paused: "border-warning/30 bg-warning/10 text-warning",
    waitingForPause: "border-warning/30 bg-warning/10 text-warning",
    complete: "border-success/30 bg-success/10 text-success",
    errored: "border-danger/30 bg-danger/10 text-danger",
    terminated: "border-danger/30 bg-danger/10 text-danger",
    rollingBack: "border-warning/30 bg-warning/10 text-warning",
    unknown: "border-line bg-surface-raised text-muted",
};

const LOG_STYLES: Partial<Record<WorkflowLog["type"], string>> = {
    workflow_queued: "text-log-muted",
    workflow_started: "text-log-warning",
    workflow_running: "text-log-warning",
    workflow_completed: "text-log-success",
    workflow_errored: "text-log-error",
    workflow_terminated: "text-log-error",
    step_started: "text-log-info",
    step_completed: "text-log-success",
    step_errored: "text-log-error",
    attempt_started: "text-log-info",
    attempt_completed: "text-log-success",
    attempt_errored: "text-log-error",
};

const formatLogTime = (timestamp: number) =>
    new Date(timestamp).toISOString().slice(11, 23);

const LogRow = ({ log }: { readonly log: WorkflowLog }) => (
    <li className="flex gap-2 whitespace-nowrap">
        <span className="text-log-muted">{formatLogTime(log.timestamp)}</span>
        <span className={LOG_STYLES[log.type] ?? "text-log-muted"}>
            {log.type}
        </span>
        {log.stepName === null ? null : (
            <span className="text-log-muted truncate">{log.stepName}</span>
        )}
    </li>
);

const Card = ({ children }: { readonly children: ReactNode }) => (
    <section className="border-line bg-surface/80 flex flex-col rounded-2xl border p-6 shadow-xl backdrop-blur-sm">
        {children}
    </section>
);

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

    const status = order.data?.status;
    const statusStyle = STATUS_STYLES[status ?? "idle"];
    const logs = order.data?.logs ?? [];
    const error = increment.error ?? start.error ?? order.error;

    return (
        <main className="bg-canvas text-ink relative min-h-screen overflow-hidden px-4 py-16 sm:py-24">
            <div
                aria-hidden
                className="from-primary/20 via-primary/5 pointer-events-none absolute inset-x-0 top-0 h-96 bg-linear-to-b to-transparent"
            />
            <div
                aria-hidden
                className="bg-primary/20 pointer-events-none absolute -top-32 left-1/2 size-96 -translate-x-1/2 rounded-full blur-3xl"
            />

            <div className="relative mx-auto w-full max-w-5xl">
                <header className="mb-12 max-w-2xl">
                    <span className="border-primary/20 bg-surface/70 text-primary inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-xs font-medium shadow-sm backdrop-blur">
                        <span className="bg-primary size-1.5 rounded-full" />
                        @cffn/cffn × TanStack Start
                    </span>
                    <h1 className="mt-5 text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
                        Cloudflare state,{" "}
                        <span className="from-primary to-primary-hover bg-linear-to-r bg-clip-text text-transparent">
                            without the class ceremony.
                        </span>
                    </h1>
                    <p className="text-muted mt-4 max-w-xl text-base">
                        A Durable Object and a Workflow, driven from typed
                        server functions with optimistic updates and a live
                        event log.
                    </p>
                </header>

                <div className="grid items-start gap-6 lg:grid-cols-2">
                    <Card>
                        <header className="flex items-start justify-between gap-4">
                            <div>
                                <h2 className="text-lg font-semibold tracking-tight">
                                    Durable Object
                                </h2>
                                <p className="text-muted mt-1 text-sm">
                                    Counter state persisted in DO storage.
                                </p>
                            </div>
                            <span className="border-line bg-surface-raised text-muted rounded-full border px-2.5 py-1 font-mono text-xs">
                                Counter
                            </span>
                        </header>

                        <div className="mt-6 grid grid-cols-2 gap-3">
                            <div className="border-line bg-surface-raised rounded-xl border p-4">
                                <p className="text-muted font-mono text-xs tracking-wider uppercase">
                                    hits
                                </p>
                                <p
                                    aria-live="polite"
                                    className="mt-1 font-mono text-3xl font-semibold tabular-nums"
                                >
                                    {counter.hits}
                                </p>
                            </div>
                            <div className="border-line bg-surface-raised rounded-xl border p-4">
                                <p className="text-muted font-mono text-xs tracking-wider uppercase">
                                    total
                                </p>
                                <p
                                    aria-live="polite"
                                    className="mt-1 font-mono text-3xl font-semibold tabular-nums"
                                >
                                    {counter.total}
                                </p>
                            </div>
                        </div>

                        <div className="mt-6 flex gap-2">
                            <button
                                aria-busy={increment.isPending}
                                className="bg-primary text-primary-foreground hover:bg-primary-hover focus-visible:outline-primary inline-flex flex-1 items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold shadow-sm transition focus-visible:outline-2 focus-visible:outline-offset-2"
                                onClick={() => {
                                    increment.mutate(1);
                                }}
                                type="button"
                            >
                                +1
                            </button>
                            <button
                                aria-busy={increment.isPending}
                                className="border-line-strong bg-surface text-ink hover:bg-surface-raised focus-visible:outline-primary inline-flex flex-1 items-center justify-center rounded-lg border px-4 py-2.5 text-sm font-semibold shadow-sm transition focus-visible:outline-2 focus-visible:outline-offset-2"
                                onClick={() => {
                                    increment.mutate(5);
                                }}
                                type="button"
                            >
                                +5
                            </button>
                        </div>
                        <p className="text-muted mt-3 text-xs">
                            Optimistic cache updates keep clicks instant.
                        </p>

                        <div className="border-line mt-6 rounded-xl border border-dashed px-4 py-3">
                            <p className="text-muted text-xs leading-relaxed">
                                <span className="text-ink font-mono">hits</span>{" "}
                                lives in per-instance vars.{" "}
                                <span className="text-ink font-mono">
                                    total
                                </span>{" "}
                                is persisted to Durable Object storage, so it
                                survives eviction.
                            </p>
                        </div>
                    </Card>

                    <Card>
                        <header className="flex items-start justify-between gap-4">
                            <div>
                                <h2 className="text-lg font-semibold tracking-tight">
                                    Workflow
                                </h2>
                                <p className="text-muted mt-1 text-sm">
                                    Three steps with retries, plus its event
                                    stream.
                                </p>
                            </div>
                            <span className="border-line bg-surface-raised text-muted rounded-full border px-2.5 py-1 font-mono text-xs">
                                OrderWorkflow
                            </span>
                        </header>

                        <div className="mt-6 flex items-end gap-2">
                            <label className="flex flex-col gap-1">
                                <span className="text-muted font-mono text-xs tracking-wider uppercase">
                                    amount
                                </span>
                                <input
                                    aria-label="Amount"
                                    className="border-line-strong bg-surface text-ink focus-visible:outline-primary w-24 rounded-lg border px-3 py-2.5 font-mono text-sm shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2"
                                    min={1}
                                    onChange={(event) => {
                                        setAmount(event.target.value);
                                    }}
                                    type="number"
                                    value={amount}
                                />
                            </label>
                            <button
                                className="bg-primary text-primary-foreground hover:bg-primary-hover focus-visible:outline-primary inline-flex flex-1 items-center justify-center rounded-lg px-4 py-2.5 text-sm font-semibold shadow-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                                disabled={start.isPending}
                                onClick={() => {
                                    start.mutate();
                                }}
                                type="button"
                            >
                                {start.isPending
                                    ? "Starting..."
                                    : "Start order"}
                            </button>
                        </div>

                        <div className="mt-5 flex flex-wrap items-center gap-2">
                            <span
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-xs ${statusStyle}`}
                            >
                                <span className="size-1.5 rounded-full bg-current" />
                                {status ?? "idle"}
                            </span>
                            <span className="text-muted truncate font-mono text-xs">
                                {orderId ?? "no instance"}
                            </span>
                        </div>

                        {order.data?.output === undefined ||
                        order.data.output === null ? null : (
                            <div className="border-success/20 bg-success/5 mt-4 rounded-lg border px-3 py-2">
                                <p className="text-success font-mono text-xs tracking-wider uppercase">
                                    receipt
                                </p>
                                <p className="text-ink mt-1 font-mono text-sm break-all">
                                    {order.data.output.receipt}
                                </p>
                            </div>
                        )}

                        <div className="border-terminal-line bg-terminal mt-5 overflow-hidden rounded-xl border">
                            <div className="border-terminal-line flex items-center gap-1.5 border-b px-3 py-2">
                                <span className="bg-danger size-2 rounded-full" />
                                <span className="bg-warning size-2 rounded-full" />
                                <span className="bg-success size-2 rounded-full" />
                                <span className="text-log-muted ml-auto font-mono text-xs">
                                    workflow.log
                                </span>
                            </div>
                            <ol className="max-h-96 space-y-0.5 overflow-auto p-3 font-mono text-xs leading-normal">
                                {logs.length === 0 ? (
                                    <li className="text-log-muted">
                                        waiting for events...
                                    </li>
                                ) : (
                                    logs.map((log) => (
                                        <LogRow key={log.eventId} log={log} />
                                    ))
                                )}
                            </ol>
                        </div>
                    </Card>
                </div>

                {error === null ? null : (
                    <p
                        className="border-danger/30 bg-danger/10 text-danger mt-6 rounded-lg border px-4 py-3 text-sm"
                        role="alert"
                    >
                        {error.message}
                    </p>
                )}

                <footer className="border-line text-muted mt-10 flex flex-wrap items-center justify-between gap-2 border-t pt-6 text-xs">
                    <span>
                        SSR prefetch · optimistic mutations · workflow polling
                    </span>
                    <span className="font-mono">TanStack Query + cffn</span>
                </footer>
            </div>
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
