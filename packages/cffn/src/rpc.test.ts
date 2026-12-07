/* oxlint-disable vitest/max-expects -- Test bodies intentionally group assertions. */

import { describe, expect, it } from "vite-plus/test";

import { defineDurableObject } from "./define.ts";
import { invokeMethod } from "./rpc.ts";
import { createTestDoCtx } from "./test-utils.ts";

interface TestEnv {
    readonly GREETING: string;
}

const env: TestEnv = { GREETING: "hello" };

describe("method invocation", () => {
    it("calls a sync handler with doCtx and the caller arguments", async () => {
        const Counter = defineDurableObject<TestEnv>()({
            memory: () => ({ value: 0 }),
            methods: {
                add(doCtx, a: number, b: number) {
                    doCtx.memory.value = a + b;

                    return doCtx.memory.value;
                },
            },
        });

        const test = createTestDoCtx(Counter, { env });

        await expect(test.call("add", 2, 3)).resolves.toBe(5);
        expect(test.memory.value).toBe(5);
    });

    it("awaits async handlers and surfaces thrown errors", async () => {
        const Failing = defineDurableObject<TestEnv>()({
            methods: {
                async fail() {
                    await Promise.resolve();

                    throw new Error("boom");
                },
            },
        });

        const test = createTestDoCtx(Failing, { env });

        await expect(test.call("fail")).rejects.toThrow("boom");
    });

    it("rejects unknown method names", async () => {
        const Counter = defineDurableObject<TestEnv>()({
            methods: {},
        });

        const test = createTestDoCtx(Counter, { env });

        await expect(
            (test.call as unknown as (name: string) => Promise<unknown>)(
                "missing"
            )
        ).rejects.toThrow(/unknown RPC/u);
    });

    it("passes arguments through invokeMethod unchanged", async () => {
        const doCtx = { env };
        const args: unknown[] = [1, "two", { three: true }];

        await expect(
            invokeMethod<typeof doCtx, number>(
                (_ctx, a: number, _b: string, _c: object) => a * 2,
                doCtx,
                args
            )
        ).resolves.toBe(2);
    });

    it("exposes handlers only as RPC methods on the compiled instance", async () => {
        const Counter = defineDurableObject<TestEnv>()({
            memory: () => ({ hits: 0 }),
            methods: {
                hit(doCtx) {
                    doCtx.memory.hits++;

                    return doCtx.memory.hits;
                },
            },
        });

        const test = createTestDoCtx(Counter, { env });

        await expect(test.call("hit")).resolves.toBe(1);
        await expect(test.call("hit")).resolves.toBe(2);
    });
});
