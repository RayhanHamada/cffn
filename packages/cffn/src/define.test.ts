/* oxlint-disable vitest/max-expects, vitest/require-mock-type-parameters -- Test bodies intentionally group assertions and use untyped spy mocks. */

import { describe, expect, it, vi } from "vite-plus/test";

import { defineDurableObject } from "./define.ts";
import { createMockDurableObjectState, createTestDoCtx } from "./test-utils.ts";

interface TestEnv {
    readonly GREETING: string;
}

interface CounterMemory {
    hits: number;
}

const state = () => createMockDurableObjectState();
const env: TestEnv = { GREETING: "hello" };

const Counter = defineDurableObject<TestEnv>()({
    memory: (): CounterMemory => ({ hits: 0 }),
    init: (doCtx) => {
        doCtx.memory.hits = 10;
    },
    methods: {
        increment(doCtx, by: number) {
            doCtx.memory.hits += by;

            return doCtx.memory.hits;
        },
        async greet(doCtx, name: string) {
            return `${doCtx.env.GREETING}, ${name}: ${doCtx.memory.hits}`;
        },
        contextInfo(doCtx) {
            return {
                id: doCtx.id.toString(),
                hasStorage: typeof doCtx.storage.get === "function",
            };
        },
    },
});

describe(defineDurableObject, () => {
    it("exposes typed RPC methods that return promises", async () => {
        const counter = new Counter(state(), env);

        const result = counter.increment(2);

        expect(result).toBeInstanceOf(Promise);
        await expect(result).resolves.toBe(12);
        await expect(counter.increment(3)).resolves.toBe(15);
        await expect(counter.greet("Ada")).resolves.toBe("hello, Ada: 15");
    });

    it("passes a per-instance context with env and storage", async () => {
        const counter = new Counter(state(), env);

        const info = await counter.contextInfo();

        expect(info.id).toBe("test");
        expect(info.hasStorage).toBeTruthy();
    });

    it("accepts a plain object for memory and clones it per instance", async () => {
        const Template = defineDurableObject<TestEnv>()({
            memory: { hits: 0, tags: [] as string[] },
            methods: {
                hit(doCtx) {
                    doCtx.memory.hits += 1;
                    doCtx.memory.tags.push("hit");

                    return doCtx.memory;
                },
            },
        });

        const first = new Template(state(), env);
        const second = new Template(state(), env);

        await expect(first.hit()).resolves.toStrictEqual({
            hits: 1,
            tags: ["hit"],
        });
        await expect(second.hit()).resolves.toStrictEqual({
            hits: 1,
            tags: ["hit"],
        });
    });

    it("rejects non-cloneable memory values with a factory hint", () => {
        expect(() =>
            defineDurableObject<TestEnv>()({
                // Functions are not structured-cloneable.
                memory: { fn: () => 1 },
                methods: {},
            })
        ).toThrow(/not structured-cloneable/u);
    });

    it("keeps memory scoped to one instance", async () => {
        const first = new Counter(state(), env);
        const second = new Counter(state(), env);

        await first.increment(1);
        await first.increment(1);
        await second.increment(5);

        await expect(first.increment(0)).resolves.toBe(12);
        await expect(second.increment(0)).resolves.toBe(15);
    });

    it("runs init inside blockConcurrencyWhile before RPCs", () => {
        const mockState = state();
        const spy = vi.spyOn(mockState, "blockConcurrencyWhile");

        new Counter(mockState, env);

        expect(spy).toHaveBeenCalledOnce();
    });

    it("blocks RPCs until an async init resolves", async () => {
        const { promise: gate, resolve: release } =
            Promise.withResolvers<void>();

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

        const instance = new Slow(state(), env);
        const result = instance.status();

        await expect(
            Promise.race([result, Promise.resolve("pending")])
        ).resolves.toBe("pending");

        release();

        await expect(result).resolves.toBeTruthy();
    });

    it("supports setup as an alias for init", async () => {
        const Setup = defineDurableObject<TestEnv>()({
            memory: () => ({ ready: false }),
            setup: (doCtx) => {
                doCtx.memory.ready = true;
            },
            methods: {
                isReady: (doCtx) => doCtx.memory.ready,
            },
        });

        const instance = new Setup(state(), env);

        await expect(instance.isReady()).resolves.toBeTruthy();
    });

    it("supports the direct definition form", async () => {
        const Direct = defineDurableObject({
            memory: () => ({ pings: 0 }),
            methods: {
                ping(doCtx) {
                    doCtx.memory.pings += 1;

                    return doCtx.memory.pings;
                },
            },
        });

        const test = createTestDoCtx(Direct);

        await expect(test.call("ping")).resolves.toBe(1);
        await expect(test.call("ping")).resolves.toBe(2);
    });

    it("supports the context-bound rpc factory form", async () => {
        const Factory = defineDurableObject<TestEnv>()({
            memory: () => ({ total: 0 }),
            methods: (rpc) => ({
                add: rpc((doCtx, a: number, b: number) => {
                    doCtx.memory.total += a + b;

                    return doCtx.memory.total;
                }),
            }),
        });

        const instance = new Factory(state(), env);

        await expect(instance.add(2, 3)).resolves.toBe(5);
        await expect(instance.add(1, 1)).resolves.toBe(7);
    });

    it("wires alarm, fetch, and WebSocket handlers", async () => {
        const Events = defineDurableObject<TestEnv>()({
            memory: () => ({
                alarms: 0,
                messages: [] as string[],
                closed: 0,
            }),
            alarm: async (doCtx, info) => {
                doCtx.memory.alarms++;
                await doCtx.storage.put("lastAlarm", info?.scheduledTime ?? 0);
            },
            fetch: (doCtx, request) =>
                new Response(
                    `${doCtx.env.GREETING}:${new URL(request.url).pathname}`
                ),
            websocket: {
                message: (doCtx, _ws, message) => {
                    if (typeof message === "string") {
                        doCtx.memory.messages.push(message);
                    }
                },
                close: (doCtx) => {
                    doCtx.memory.closed++;
                },
            },
            methods: {
                snapshot: (doCtx) => doCtx.memory,
            },
        });

        const mockState = state();
        const instance = new Events(mockState, env);

        await instance.alarm?.({
            isRetry: false,
            retryCount: 0,
            scheduledTime: 1234,
        });

        const response = await instance.fetch?.(
            new Request("https://x.test/path")
        );

        await expect(response?.text()).resolves.toBe("hello:/path");
        await expect(mockState.storage.get("lastAlarm")).resolves.toBe(1234);

        const fakeSocket = {} as WebSocket;
        await instance.webSocketMessage?.(fakeSocket, "ping");
        await instance.webSocketClose?.(fakeSocket, 1000, "done", true);

        await expect(instance.snapshot()).resolves.toStrictEqual({
            alarms: 1,
            messages: ["ping"],
            closed: 1,
        });
    });

    it("rejects reserved method names at definition time", () => {
        expect(() =>
            defineDurableObject<TestEnv>()({
                methods: {
                    fetch: () => new Response("no"),
                },
            })
        ).toThrow(/reserved/u);
    });
});
