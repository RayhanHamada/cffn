/* oxlint-disable vitest/max-expects, vitest/require-mock-type-parameters -- Test bodies intentionally group assertions and use untyped spy mocks. */

import { describe, expect, it } from "vite-plus/test";

import { defineDurableObject } from "./define.ts";
import { createMockDurableObjectState, createTestDoCtx } from "./test-utils.ts";

interface TestEnv {
    readonly GREETING: string;
}

const env: TestEnv = { GREETING: "hello" };

const Events = defineDurableObject({
    vars: () => ({
        alarms: 0,
        messages: [] as string[],
        closed: 0,
        errors: 0,
        counter: 0,
        connections: 0,
    }),
    init: (doCtx) => {
        doCtx.vars.counter = 10;
    },
    alarm: async (doCtx, info) => {
        doCtx.vars.alarms++;
        await doCtx.storage.put("alarmAt", info?.scheduledTime ?? 0);
    },
    connect: (doCtx) => {
        doCtx.vars.connections++;
    },
    fetch: async (doCtx, request) =>
        new Response(`${doCtx.env.GREETING}:${new URL(request.url).pathname}`),
    websocket: {
        message: (doCtx, _ws, message) => {
            if (typeof message === "string") {
                doCtx.vars.messages.push(message);
            }
        },
        close: (doCtx, _ws, code) => {
            doCtx.vars.closed += code === 1000 ? 1 : 0;
        },
        error: (doCtx) => {
            doCtx.vars.errors++;
        },
    },
    methods: {
        increment(doCtx, by: number) {
            doCtx.vars.counter += by;

            return doCtx.vars.counter;
        },
    },
});

describe(createTestDoCtx, () => {
    it("runs init and invokes RPC methods with typed arguments", async () => {
        const test = createTestDoCtx(Events, { env });

        await test.ready;

        await expect(test.call("increment", 5)).resolves.toBe(15);
        expect(test.vars.counter).toBe(15);
        expect(test.doCtx.vars).toBe(test.vars);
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

        // Older compatibility dates invoke alarm() without AlarmInvocationInfo.
        await test.alarm();

        expect(test.vars.alarms).toBe(1);
        await expect(test.ctx.storage.get("alarmAt")).resolves.toBe(0);

        await test.alarm({
            isRetry: false,
            retryCount: 0,
            scheduledTime: 4242,
        });

        expect(test.vars.alarms).toBe(2);
        await expect(test.ctx.storage.get("alarmAt")).resolves.toBe(4242);

        await test.connect({} as Socket);

        expect(test.vars.connections).toBe(1);

        const response = await test.fetch(
            new Request("https://example.com/path")
        );

        await expect(response.text()).resolves.toBe("hello:/path");

        const socket = {} as WebSocket;

        await test.websocket.message(socket, "one");

        await test.websocket.message(socket, "two");

        await test.websocket.close(socket, 1000, "ok", true);

        await test.websocket.error(socket, new Error("boom"));

        expect(test.vars.messages).toStrictEqual(["one", "two"]);
        expect(test.vars.closed).toBe(1);
        expect(test.vars.errors).toBe(1);
    });

    it("tracks waitUntil promises and tagged hibernatable sockets", async () => {
        const mockState = createMockDurableObjectState();
        const tagged = {} as WebSocket;
        const untagged = {} as WebSocket;
        const pending = Promise.resolve("done");

        mockState.waitUntil(pending);
        mockState.acceptWebSocket(tagged, ["room", "user"]);
        mockState.acceptWebSocket(untagged);

        expect(mockState.pending).toStrictEqual([pending]);
        expect(mockState.getWebSockets()).toStrictEqual([tagged, untagged]);
        expect(mockState.getWebSockets("room")).toStrictEqual([tagged]);
        expect(mockState.getWebSockets("missing")).toStrictEqual([]);
        expect(mockState.getTags(tagged)).toStrictEqual(["room", "user"]);
        expect(mockState.getTags(untagged)).toStrictEqual([]);

        await expect(pending).resolves.toBe("done");
    });

    it("clones a plain-object vars template per harness", async () => {
        const Template = defineDurableObject({
            vars: { hits: 0, tags: [] as string[] },
            methods: {
                hit(doCtx) {
                    doCtx.vars.hits += 1;
                    doCtx.vars.tags.push("hit");

                    return doCtx.vars.hits;
                },
            },
        });

        const first = createTestDoCtx(Template, { env });
        const second = createTestDoCtx(Template, { env });

        await expect(first.call("hit")).resolves.toBe(1);
        await expect(second.call("hit")).resolves.toBe(1);
        expect(first.vars.tags).toStrictEqual(["hit"]);
        expect(second.vars.tags).toStrictEqual(["hit"]);
    });

    it("blocks calls until init resolves", async () => {
        const { promise: gate, resolve } = Promise.withResolvers<void>();
        let initialized = false;

        const Slow = defineDurableObject({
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
        const Broken = defineDurableObject({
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

    it("supports overriding vars and the mock state", async () => {
        const VarsOnly = defineDurableObject({
            vars: () => ({ counter: 0 }),
            methods: {
                read: (doCtx) => doCtx.vars.counter,
            },
        });

        const test = createTestDoCtx(VarsOnly, {
            env,
            vars: { counter: 99 },
            id: "custom",
        });

        await test.ready;

        expect(test.vars.counter).toBe(99);
        expect(test.ctx.id.toString()).toBe("custom");
        await expect(test.call("read")).resolves.toBe(99);
    });

    it("throws when invoking handlers that are not defined", async () => {
        const Minimal = defineDurableObject({
            methods: {
                ping: () => "pong",
            },
        });

        const test = createTestDoCtx(Minimal, { env });

        await expect(test.alarm()).rejects.toThrow("no alarm handler");
        await expect(
            test.fetch(new Request("https://example.com"))
        ).rejects.toThrow("no fetch handler");
        await expect(test.connect({} as Socket)).rejects.toThrow(
            "no connect handler"
        );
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
