/* oxlint-disable vitest/max-expects, vitest/require-mock-type-parameters -- Test bodies intentionally group assertions and use untyped spy mocks. */

import { describe, expect, it } from "vite-plus/test";

import { defineDurableObject } from "./define.ts";
import { createTestDoCtx } from "./test-utils.ts";

interface TestEnv {
    readonly GREETING: string;
}

const env: TestEnv = { GREETING: "hello" };

const Events = defineDurableObject<TestEnv>()({
    memory: () => ({
        alarms: 0,
        messages: [] as string[],
        closed: 0,
        errors: 0,
        counter: 0,
    }),
    init: (doCtx) => {
        doCtx.memory.counter = 10;
    },
    alarm: async (doCtx, info) => {
        doCtx.memory.alarms++;
        await doCtx.storage.put("alarmAt", info?.scheduledTime ?? 0);
    },
    fetch: async (doCtx, request) =>
        new Response(`${doCtx.env.GREETING}:${new URL(request.url).pathname}`),
    websocket: {
        message: (doCtx, _ws, message) => {
            if (typeof message === "string") {
                doCtx.memory.messages.push(message);
            }
        },
        close: (doCtx, _ws, code) => {
            doCtx.memory.closed += code === 1000 ? 1 : 0;
        },
        error: (doCtx) => {
            doCtx.memory.errors++;
        },
    },
    methods: {
        increment(doCtx, by: number) {
            doCtx.memory.counter += by;

            return doCtx.memory.counter;
        },
    },
});

describe(createTestDoCtx, () => {
    it("runs init and invokes RPC methods with typed arguments", async () => {
        const test = createTestDoCtx(Events, { env });

        await test.ready;

        await expect(test.call("increment", 5)).resolves.toBe(15);
        expect(test.memory.counter).toBe(15);
        expect(test.doCtx.memory).toBe(test.memory);
        expect(test.env).toBe(env);

        const assertInvalidCall = (call: typeof test.call) => {
            // @ts-expect-error increment takes a number
            void call("increment", "five");
            // @ts-expect-error unknown method
            void call("missing");
        };

        expect(assertInvalidCall).toBeTypeOf("function");
    });

    it("invokes alarm, fetch, and WebSocket handlers", async () => {
        const test = createTestDoCtx(Events, { env });

        await test.alarm({
            isRetry: false,
            retryCount: 0,
            scheduledTime: 4242,
        });

        expect(test.memory.alarms).toBe(1);
        await expect(test.ctx.storage.get("alarmAt")).resolves.toBe(4242);

        const response = await test.fetch(
            new Request("https://example.com/path")
        );

        await expect(response.text()).resolves.toBe("hello:/path");

        const socket = {} as WebSocket;

        await test.websocket.message(socket, "one");

        await test.websocket.message(socket, "two");

        await test.websocket.close(socket, 1000, "ok", true);

        await test.websocket.error(socket, new Error("boom"));

        expect(test.memory.messages).toStrictEqual(["one", "two"]);
        expect(test.memory.closed).toBe(1);
        expect(test.memory.errors).toBe(1);
    });

    it("clones a plain-object memory template per harness", async () => {
        const Template = defineDurableObject<TestEnv>()({
            memory: { hits: 0, tags: [] as string[] },
            methods: {
                hit(doCtx) {
                    doCtx.memory.hits += 1;
                    doCtx.memory.tags.push("hit");

                    return doCtx.memory.hits;
                },
            },
        });

        const first = createTestDoCtx(Template, { env });
        const second = createTestDoCtx(Template, { env });

        await expect(first.call("hit")).resolves.toBe(1);
        await expect(second.call("hit")).resolves.toBe(1);
        expect(first.memory.tags).toStrictEqual(["hit"]);
        expect(second.memory.tags).toStrictEqual(["hit"]);
    });

    it("blocks calls until init resolves", async () => {
        const { promise: gate, resolve } = Promise.withResolvers<void>();
        let initialized = false;

        const Slow = defineDurableObject<TestEnv>()({
            init: async () => {
                await gate;
                initialized = true;
            },
            methods: {
                status: () => initialized,
            },
        });

        const test = createTestDoCtx(Slow, { env });
        const call = test.call("status");

        await expect(
            Promise.race([call, Promise.resolve("pending")])
        ).resolves.toBe("pending");

        resolve();

        await expect(call).resolves.toBeTruthy();
    });

    it("surfaces init failures through ready and calls", async () => {
        const Broken = defineDurableObject<TestEnv>()({
            init: () => {
                throw new Error("init failed");
            },
            methods: {
                ping: () => "pong",
            },
        });

        const test = createTestDoCtx(Broken, { env });

        await expect(test.ready).rejects.toThrow("init failed");
        await expect(test.call("ping")).rejects.toThrow("init failed");
    });

    it("supports overriding memory and the mock state", async () => {
        const MemoryOnly = defineDurableObject<TestEnv>()({
            memory: () => ({ counter: 0 }),
            methods: {
                read: (doCtx) => doCtx.memory.counter,
            },
        });

        const test = createTestDoCtx(MemoryOnly, {
            env,
            memory: { counter: 99 },
            id: "custom",
        });

        await test.ready;

        expect(test.memory.counter).toBe(99);
        expect(test.ctx.id.toString()).toBe("custom");
        await expect(test.call("read")).resolves.toBe(99);
    });

    it("throws when invoking handlers that are not defined", async () => {
        const Minimal = defineDurableObject<TestEnv>()({
            methods: {
                ping: () => "pong",
            },
        });

        const test = createTestDoCtx(Minimal, { env });

        await expect(test.alarm()).rejects.toThrow("no alarm handler");
        await expect(
            test.fetch(new Request("https://example.com"))
        ).rejects.toThrow("no fetch handler");
        await expect(
            test.websocket.message({} as WebSocket, "hi")
        ).rejects.toThrow("no WebSocket message handler");
    });

    it("invokes an unknown method name defensively", async () => {
        const test = createTestDoCtx(Events, { env });

        const callUnknown = test.call as (
            name: string,
            ...args: unknown[]
        ) => Promise<unknown>;

        await expect(callUnknown("nope")).rejects.toThrow(
            'unknown RPC method "nope"'
        );
    });
});
