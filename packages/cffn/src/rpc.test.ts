/* oxlint-disable vitest/max-expects, vitest/require-mock-type-parameters -- Test bodies intentionally group assertions and use untyped spy mocks. */

import { describe, expect, it } from "vite-plus/test";

import { defineDurableObject } from "./define.ts";
import { rpc, withMiddleware, withSchema } from "./rpc.ts";
import type { RpcMiddleware, RpcSchema } from "./rpc.ts";
import { createTestDoCtx } from "./test-utils.ts";

interface TestEnv {
    readonly GREETING: string;
}

const env: TestEnv = { GREETING: "hello" };

const parseAddArgs: RpcSchema<[number, number]> = (args) => {
    if (args.length !== 2) {
        throw new Error("expected two arguments");
    }

    const [a, b] = args;

    if (typeof a !== "number" || typeof b !== "number" || a < 0 || b < 0) {
        throw new Error("expected non-negative numbers");
    }

    return [a, b];
};

describe("rpc middleware and schemas", () => {
    it("runs middleware in order around the handler", async () => {
        const events: string[] = [];

        const outer: RpcMiddleware = async (_doCtx, args, next) => {
            events.push(`outer:before:${args.length}`);
            const result = await next();
            events.push("outer:after");

            return result;
        };

        const inner: RpcMiddleware = async (_doCtx, args, next) => {
            events.push(`inner:before:${args.length}`);
            const result = await next();
            events.push("inner:after");

            return result;
        };

        const Logged = defineDurableObject<TestEnv>()({
            memory: () => ({ value: 0 }),
            methods: (rpcFunction) => ({
                add: rpcFunction(
                    (doCtx, a: number, b: number) => {
                        events.push("handler");
                        doCtx.memory.value = a + b;

                        return doCtx.memory.value;
                    },
                    withMiddleware(outer, inner)
                ),
            }),
        });

        const test = createTestDoCtx(Logged, { env });

        await expect(test.call("add", 2, 3)).resolves.toBe(5);
        expect(events).toStrictEqual([
            "outer:before:2",
            "inner:before:2",
            "handler",
            "inner:after",
            "outer:after",
        ]);
    });

    it("validates arguments before middleware or the handler runs", async () => {
        let middlewareRuns = 0;
        let handlerRuns = 0;

        const Validated = defineDurableObject<TestEnv>()({
            methods: (rpcFunction) => ({
                add: rpcFunction(
                    (_doCtx, a: number, b: number) => {
                        handlerRuns++;

                        return a + b;
                    },
                    withSchema(parseAddArgs),
                    withMiddleware(async (_doCtx, _args, next) => {
                        middlewareRuns++;

                        return await next();
                    })
                ),
            }),
        });

        const test = createTestDoCtx(Validated, { env });

        await expect(test.call("add", -1, 2)).rejects.toThrow(
            "expected non-negative numbers"
        );
        expect(middlewareRuns).toBe(0);
        expect(handlerRuns).toBe(0);

        await expect(test.call("add", 4, 5)).resolves.toBe(9);
        expect(middlewareRuns).toBe(1);
        expect(handlerRuns).toBe(1);
    });

    it("replaces arguments with a schema's parsed output", async () => {
        const Parsed = defineDurableObject<TestEnv>()({
            methods: (rpcFunction) => ({
                kind: rpcFunction(
                    (_doCtx, value: number | string) => typeof value,
                    withSchema((args) => [Number(args[0])] as [number])
                ),
            }),
        });

        const test = createTestDoCtx(Parsed, { env });

        await expect(test.call("kind", "7")).resolves.toBe("number");
    });

    it("accepts middleware and schema through the options object", async () => {
        const seen: string[] = [];

        const Configured = defineDurableObject<TestEnv>()({
            methods: (rpcFunction) => ({
                echo: rpcFunction(
                    (_doCtx, value: string) => {
                        seen.push("handler");

                        return value;
                    },
                    {
                        schema: (args) => [String(args[0])] as [string],
                        middleware: [
                            async (_doCtx, _args, next) => {
                                seen.push("middleware");

                                return await next();
                            },
                        ],
                    }
                ),
            }),
        });

        const test = createTestDoCtx(Configured, { env });

        await expect(test.call("echo", "hi")).resolves.toBe("hi");
        expect(seen).toStrictEqual(["middleware", "handler"]);
    });

    it("can short-circuit with auth middleware", async () => {
        let handlerRuns = false;

        const requireUser: RpcMiddleware = () => {
            throw new Error("unauthorized");
        };

        const Guarded = defineDurableObject<TestEnv>()({
            methods: (rpcFunction) => ({
                deleteEverything: rpcFunction(() => {
                    handlerRuns = true;

                    return "deleted";
                }, requireUser),
            }),
        });

        const test = createTestDoCtx(Guarded, { env });

        await expect(test.call("deleteEverything")).rejects.toThrow(
            "unauthorized"
        );
        expect(handlerRuns).toBeFalsy();
    });

    it("lets middleware map errors", async () => {
        const errorMapping: RpcMiddleware = async (_doCtx, _args, next) => {
            try {
                return await next();
            } catch {
                throw new Error("mapped error");
            }
        };

        const Mapped = defineDurableObject<TestEnv>()({
            methods: (rpcFunction) => ({
                fail: rpcFunction(() => {
                    throw new Error("raw error");
                }, errorMapping),
            }),
        });

        const test = createTestDoCtx(Mapped, { env });

        await expect(test.call("fail")).rejects.toThrow("mapped error");
    });

    it("supports the standalone rpc helper with an annotated context", async () => {
        const Standalone = defineDurableObject<TestEnv>()({
            memory: () => ({ value: 1 }),
            methods: {
                read: rpc(
                    (doCtx: { readonly env: TestEnv }) => doCtx.env.GREETING
                ),
            },
        });

        const test = createTestDoCtx(Standalone, { env });

        await expect(test.call("read")).resolves.toBe("hello");
    });
});
