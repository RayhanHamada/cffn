import { describe, expect, expectTypeOf, it } from "vite-plus/test";

import { type HandlersDefinition, handlers } from "./handlers.ts";

interface TestEnv {
    readonly GREETING: string;
}

const env: TestEnv = { GREETING: "hello" };

const ctx = {
    passThroughOnException: () => {},
    waitUntil: () => {},
} as unknown as ExecutionContext;

const incomingRequest = (): Parameters<
    NonNullable<ExportedHandler["fetch"]>
>[0] =>
    new Request("https://example.com/") as unknown as Parameters<
        NonNullable<ExportedHandler["fetch"]>
    >[0];

const required = <Value>(value: Value | undefined): Value => {
    if (value === undefined) {
        throw new Error("handler was not compiled");
    }

    return value;
};

describe(handlers, () => {
    it("returns the definition unchanged", () => {
        const definition = {
            fetch: () => new Response("ok"),
        };

        expect(handlers(definition)).toBe(definition);
    });

    it("keeps the native event, env, and ctx positions", async () => {
        const request = incomingRequest();

        const compiled = handlers({
            fetch: (event, bindings: TestEnv, execution) => {
                expect(event).toBe(request);
                expect(bindings).toBe(env);
                expect(execution).toBe(ctx);

                return new Response(bindings.GREETING);
            },
        });

        const response = await required(compiled.fetch)(request, env, ctx);

        await expect(response.text()).resolves.toBe("hello");
    });

    it("preserves every native ExportedHandler field", () => {
        const compiled = handlers({
            fetch: () => new Response(),
            connect: () => {},
            tail: () => {},
            trace: () => {},
            tailStream: () => {},
            scheduled: () => {},
            test: () => {},
            email: () => {},
            queue: () => {},
        });

        expect(Object.keys(compiled)).toStrictEqual([
            "fetch",
            "connect",
            "tail",
            "trace",
            "tailStream",
            "scheduled",
            "test",
            "email",
            "queue",
        ]);
    });

    it("defaults Env to unknown", () => {
        const compiled = handlers({
            fetch: (_request, bindings) => {
                expectTypeOf(bindings).toEqualTypeOf<unknown>();

                return new Response();
            },
        });

        expectTypeOf(compiled).toEqualTypeOf<HandlersDefinition<unknown>>();
    });

    it("infers Env and QueueMessage from annotated handlers", () => {
        const compiled = handlers({
            fetch: (_request, bindings: TestEnv) =>
                new Response(bindings.GREETING),
            queue: (
                _batch: MessageBatch<{ readonly id: string }>,
                _bindings: TestEnv
            ) => {
                // no-op
            },
        });

        expectTypeOf(compiled).toEqualTypeOf<
            ExportedHandler<TestEnv, { readonly id: string }>
        >();
    });
});
