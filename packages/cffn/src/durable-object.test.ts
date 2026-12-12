/* oxlint-disable vitest/max-expects, vitest/require-mock-type-parameters -- Test bodies intentionally group assertions and use untyped spy mocks. */

import { describe, expect, expectTypeOf, it, vi } from "vite-plus/test";

import { DO_DEFINITION, type DoMethods } from "./durable-object-rpc.ts";
import {
    type DoContext,
    type DoDefinition,
    defineDurableObject,
} from "./durable-object.ts";
import { createMockDurableObjectState, createTestDoCtx } from "./test-utils.ts";

interface TestEnv {
    readonly GREETING: string;
}

interface CounterVars {
    hits: number;
}

const state = () => createMockDurableObjectState();
const env: TestEnv = { GREETING: "hello" };

const Counter = defineDurableObject({
    vars: (): CounterVars => ({ hits: 0 }),
    init: (ctx) => {
        ctx.vars.hits = 10;
    },
    methods: {
        increment(ctx, by: number) {
            ctx.vars.hits += by;

            return ctx.vars.hits;
        },
        async greet(ctx, name: string) {
            return `${ctx.env.GREETING}, ${name}: ${ctx.vars.hits}`;
        },
        contextInfo(ctx) {
            return {
                id: ctx.id.toString(),
                hasStorage: typeof ctx.storage.get === "function",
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

    it("accepts a plain object for vars and clones it per instance", async () => {
        const Template = defineDurableObject({
            vars: { hits: 0, tags: [] as string[] },
            methods: {
                hit(ctx) {
                    ctx.vars.hits += 1;
                    ctx.vars.tags.push("hit");

                    return ctx.vars;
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

    it("rejects non-cloneable vars values with a factory hint", () => {
        expect(() =>
            defineDurableObject({
                // Functions are not structured-cloneable.
                vars: { fn: () => 1 },
                methods: {},
            })
        ).toThrow(/not structured-cloneable/u);
    });

    it("keeps vars scoped to one instance", async () => {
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

        const Slow = defineDurableObject({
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
        const Setup = defineDurableObject({
            vars: () => ({ ready: false }),
            setup: (ctx) => {
                ctx.vars.ready = true;
            },
            methods: {
                isReady: (ctx) => ctx.vars.ready,
            },
        });

        const instance = new Setup(state(), env);

        await expect(instance.isReady()).resolves.toBeTruthy();
    });

    it("supports the direct definition form", async () => {
        const Direct = defineDurableObject({
            vars: () => ({ pings: 0 }),
            methods: {
                ping(ctx) {
                    ctx.vars.pings += 1;

                    return ctx.vars.pings;
                },
            },
        });

        const test = createTestDoCtx(Direct);

        await expect(test.call("ping")).resolves.toBe(1);
        await expect(test.call("ping")).resolves.toBe(2);
    });

    it("types every handler with this: void", () => {
        type Definition = DoDefinition<
            TestEnv,
            CounterVars,
            DoMethods<DoContext<TestEnv, CounterVars>>
        >;

        type WebSocketMessage = NonNullable<
            NonNullable<Definition["websocket"]>["message"]
        >;

        // oxlint-disable-next-line anti-slop/require-readable-spacing -- type-level assertions read as one block.
        expectTypeOf<
            ThisParameterType<NonNullable<Definition["init"]>>
        >().toEqualTypeOf<void>();
        expectTypeOf<
            ThisParameterType<NonNullable<Definition["alarm"]>>
        >().toEqualTypeOf<void>();
        expectTypeOf<
            ThisParameterType<NonNullable<Definition["fetch"]>>
        >().toEqualTypeOf<void>();
        expectTypeOf<
            ThisParameterType<NonNullable<Definition["connect"]>>
        >().toEqualTypeOf<void>();
        expectTypeOf<
            ThisParameterType<WebSocketMessage>
        >().toEqualTypeOf<void>();
        expectTypeOf<
            ThisParameterType<
                DoMethods<DoContext<TestEnv, CounterVars>>[string]
            >
        >().toEqualTypeOf<void>();
    });

    it("runs every handler with an undefined this", async () => {
        const methods: unknown[] = [];
        const lifecycles: unknown[] = [];
        const websockets: unknown[] = [];
        const contexts: unknown[] = [];

        const Probe = defineDurableObject({
            vars: () => ({ hits: 0 }),
            init(ctx) {
                // `this` is `void`, which is assignable to `unknown`, so the
                // receiver can be captured and asserted at runtime.
                lifecycles.push(this);
                contexts.push(ctx);
            },
            alarm(ctx) {
                lifecycles.push(this);
                contexts.push(ctx);
            },
            fetch(ctx) {
                lifecycles.push(this);
                contexts.push(ctx);

                return new Response(String(ctx.vars.hits));
            },
            connect(ctx) {
                lifecycles.push(this);
                contexts.push(ctx);
            },
            methods: {
                increment(ctx) {
                    methods.push(this);
                    contexts.push(ctx);

                    return ctx.vars.hits + 1;
                },
            },
            websocket: {
                message(ctx) {
                    websockets.push(this);
                    contexts.push(ctx);
                },
                close(ctx) {
                    websockets.push(this);
                    contexts.push(ctx);
                },
                error(ctx) {
                    websockets.push(this);
                    contexts.push(ctx);
                },
            },
        });

        const test = createTestDoCtx(Probe, { env });

        await test.ready;

        await test.call("increment");

        await test.alarm();

        await test.fetch(new Request("https://example.com/"));

        await test.connect({} as Socket);

        await test.websocket.message({} as WebSocket, "ping");

        await test.websocket.close({} as WebSocket, 1000, "", true);

        await test.websocket.error({} as WebSocket, new Error("boom"));

        expect(methods).toStrictEqual([undefined]);
        expect(lifecycles).toStrictEqual([
            undefined,
            undefined,
            undefined,
            undefined,
        ]);
        expect(websockets).toStrictEqual([undefined, undefined, undefined]);
        expect(contexts).toHaveLength(8);
        expect(contexts.every((ctx) => ctx === test.ctx)).toBeTruthy();
    });

    it("supports plain object methods with contextual ctx typing", async () => {
        const Factory = defineDurableObject({
            vars: () => ({ total: 0 }),
            methods: {
                add(ctx, a: number, b: number) {
                    ctx.vars.total += a + b;

                    return ctx.vars.total;
                },
            },
        });

        const instance = new Factory(state(), env);

        await expect(instance.add(2, 3)).resolves.toBe(5);
        await expect(instance.add(1, 1)).resolves.toBe(7);
    });

    it("wires connect, alarm, fetch, and WebSocket handlers", async () => {
        const Events = defineDurableObject({
            vars: () => ({
                connections: 0,
                alarms: 0,
                messages: [] as string[],
                closed: 0,
                errors: 0,
            }),
            connect: (ctx) => {
                ctx.vars.connections++;
            },
            alarm: async (ctx, info) => {
                ctx.vars.alarms++;
                await ctx.storage.put("lastAlarm", info?.scheduledTime ?? 0);
            },
            fetch: (ctx, request) =>
                new Response(
                    `${ctx.env.GREETING}:${new URL(request.url).pathname}`
                ),
            websocket: {
                message: (ctx, _ws, message) => {
                    if (typeof message === "string") {
                        ctx.vars.messages.push(message);
                    }
                },
                close: (ctx) => {
                    ctx.vars.closed++;
                },
                error: (ctx) => {
                    ctx.vars.errors++;
                },
            },
            methods: {
                snapshot: (ctx) => ctx.vars,
            },
        });

        const mockState = state();
        const instance = new Events(mockState, env);

        await instance.connect?.({} as Socket);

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
        await instance.webSocketError?.(fakeSocket, new Error("boom"));

        await expect(instance.snapshot()).resolves.toStrictEqual({
            connections: 1,
            alarms: 1,
            messages: ["ping"],
            closed: 1,
            errors: 1,
        });
    });

    it("forwards platform arguments unchanged to lifecycle handlers", async () => {
        const request = new Request("https://x.test/args");
        const socket = {} as Socket;
        const ws = {} as WebSocket;
        const error = new Error("boom");

        const alarmInfo = {
            isRetry: true,
            retryCount: 2,
            scheduledTime: 99,
        };

        const seen: unknown[] = [];

        const Args = defineDurableObject({
            alarm: (_ctx, info) => {
                seen.push(info);
            },
            fetch: (_ctx, incoming) => {
                seen.push(incoming);

                return new Response("ok");
            },
            connect: (_ctx, connection) => {
                seen.push(connection);
            },
            websocket: {
                message: (_ctx, webSocket, message) => {
                    seen.push(webSocket, message);
                },
                close: (_ctx, webSocket, code, reason, wasClean) => {
                    seen.push(webSocket, code, reason, wasClean);
                },
                error: (_ctx, webSocket, websocketError) => {
                    seen.push(webSocket, websocketError);
                },
            },
            methods: {},
        });

        const instance = new Args(state(), env);

        await instance.alarm?.(alarmInfo);
        await instance.fetch?.(request);
        await instance.connect?.(socket);
        await instance.webSocketMessage?.(ws, "text");
        await instance.webSocketMessage?.(ws, new ArrayBuffer(4));
        await instance.webSocketClose?.(ws, 1001, "away", false);
        await instance.webSocketError?.(ws, error);

        expect(seen).toStrictEqual([
            alarmInfo,
            request,
            socket,
            ws,
            "text",
            ws,
            expect.any(ArrayBuffer),
            ws,
            1001,
            "away",
            false,
            ws,
            error,
        ]);
    });

    it("blocks every lifecycle handler until async init resolves", async () => {
        const { promise: gate, resolve: release } =
            Promise.withResolvers<void>();

        const events: string[] = [];

        const Blocked = defineDurableObject({
            init: async () => {
                await gate;
                events.push("init");
            },
            alarm: () => {
                events.push("alarm");
            },
            fetch: () => {
                events.push("fetch");

                return new Response("ok");
            },
            connect: () => {
                events.push("connect");
            },
            websocket: {
                message: () => {
                    events.push("message");
                },
                close: () => {
                    events.push("close");
                },
                error: () => {
                    events.push("error");
                },
            },
            methods: {
                rpc: () => {
                    events.push("rpc");
                },
            },
        });

        // Every hook is present on the compiled prototype; the final
        // `events` assertion catches omissions. The cast exposes them as
        // non-optional so the invocation array is entirely Promise-typed.
        interface LifecycleInstance {
            readonly rpc: () => Promise<void>;
            readonly alarm: () => Promise<void>;
            readonly fetch: (request: Request) => Promise<Response>;
            readonly connect: (socket: Socket) => Promise<void>;
            readonly webSocketMessage: (
                ws: WebSocket,
                message: string | ArrayBuffer
            ) => Promise<void>;
            readonly webSocketClose: (
                ws: WebSocket,
                code: number,
                reason: string,
                wasClean: boolean
            ) => Promise<void>;
            readonly webSocketError: (
                ws: WebSocket,
                error: unknown
            ) => Promise<void>;
        }

        const instance = new Blocked(
            state(),
            env
        ) as unknown as LifecycleInstance;

        const socket = {} as WebSocket;

        const invocations: Promise<unknown>[] = [
            instance.rpc(),
            instance.alarm(),
            instance.fetch(new Request("https://x.test")),
            instance.connect({} as Socket),
            instance.webSocketMessage(socket, "ping"),
            instance.webSocketClose(socket, 1000, "done", true),
            instance.webSocketError(socket, new Error("boom")),
        ];

        await expect(
            Promise.race([Promise.all(invocations), Promise.resolve("pending")])
        ).resolves.toBe("pending");
        expect(events).toStrictEqual([]);

        release();

        await Promise.all(invocations);
        expect(events).toStrictEqual([
            "init",
            "rpc",
            "alarm",
            "fetch",
            "connect",
            "message",
            "close",
            "error",
        ]);
    });

    it("surfaces init failures through lifecycle handlers", async () => {
        const Broken = defineDurableObject({
            init: () => {
                throw new Error("init failed");
            },
            alarm: () => {},
            fetch: () => new Response("ok"),
            connect: () => {},
            websocket: {
                message: () => {},
                close: () => {},
                error: () => {},
            },
            methods: {
                ping: () => "pong",
            },
        });

        const instance = new Broken(state(), env);
        const socket = {} as WebSocket;

        await expect(instance.ping()).rejects.toThrow("init failed");
        await expect(instance.alarm?.()).rejects.toThrow("init failed");
        await expect(
            instance.fetch?.(new Request("https://x.test"))
        ).rejects.toThrow("init failed");
        await expect(instance.connect?.({} as Socket)).rejects.toThrow(
            "init failed"
        );
        await expect(
            instance.webSocketMessage?.(socket, "ping")
        ).rejects.toThrow("init failed");
        await expect(
            instance.webSocketClose?.(socket, 1000, "done", true)
        ).rejects.toThrow("init failed");
        await expect(
            instance.webSocketError?.(socket, new Error("boom"))
        ).rejects.toThrow("init failed");
    });

    it("fails construction when the vars factory throws", () => {
        const BrokenVars = defineDurableObject({
            vars: () => {
                throw new Error("vars failed");
            },
            methods: {},
        });

        expect(() => new BrokenVars(state(), env)).toThrow("vars failed");
    });

    it("propagates errors thrown by lifecycle handlers", async () => {
        const FailLifecycle = defineDurableObject({
            alarm: () => {
                throw new Error("alarm failed");
            },
            fetch: () => {
                throw new Error("fetch failed");
            },
            connect: () => {
                throw new Error("connect failed");
            },
            websocket: {
                message: () => {
                    throw new Error("message failed");
                },
                close: () => {
                    throw new Error("close failed");
                },
                error: () => {
                    throw new Error("error failed");
                },
            },
            methods: {},
        });

        const instance = new FailLifecycle(state(), env);
        const socket = {} as WebSocket;

        await expect(instance.alarm?.()).rejects.toThrow("alarm failed");
        await expect(
            instance.fetch?.(new Request("https://x.test"))
        ).rejects.toThrow("fetch failed");
        await expect(instance.connect?.({} as Socket)).rejects.toThrow(
            "connect failed"
        );
        await expect(
            instance.webSocketMessage?.(socket, "ping")
        ).rejects.toThrow("message failed");
        await expect(
            instance.webSocketClose?.(socket, 1000, "done", true)
        ).rejects.toThrow("close failed");
        await expect(
            instance.webSocketError?.(socket, new Error("boom"))
        ).rejects.toThrow("error failed");
    });

    it("re-runs init and resets vars when the instance restarts", async () => {
        const Restart = defineDurableObject({
            vars: () => ({ hits: 0 }),
            init: async (ctx) => {
                const constructions =
                    (await ctx.storage.get<number>("constructions")) ?? 0;

                await ctx.storage.put("constructions", constructions + 1);
                ctx.vars.hits = 100;
            },
            methods: {
                bump: (ctx) => ++ctx.vars.hits,
            },
        });

        const mockState = state();
        const first = new Restart(mockState, env);

        await expect(first.bump()).resolves.toBe(101);

        // Hibernation/eviction drops the instance; the next event constructs
        // a new one against the same storage.
        const second = new Restart(mockState, env);

        await expect(second.bump()).resolves.toBe(101);
        await expect(mockState.storage.get("constructions")).resolves.toBe(2);
    });

    it("keeps setup from overriding init", async () => {
        const Both = defineDurableObject({
            vars: () => ({ source: "none" }),
            init: (ctx) => {
                ctx.vars.source = "init";
            },
            setup: (ctx) => {
                ctx.vars.source = "setup";
            },
            methods: {
                source: (ctx) => ctx.vars.source,
            },
        });

        await expect(new Both(state(), env).source()).resolves.toBe("init");
    });

    it("rejects calls on instances not constructed by the class", async () => {
        const orphan = Object.create(Counter.prototype) as {
            increment: (by: number) => Promise<number>;
        };

        await expect(orphan.increment(1)).rejects.toThrow(
            /not constructed by the compiled class/u
        );
    });

    it("rejects every reserved lifecycle and stub name as a method", () => {
        const reserved = [
            "fetch",
            "connect",
            "alarm",
            "webSocketMessage",
            "webSocketClose",
            "webSocketError",
            "dup",
            "constructor",
        ];

        for (const name of reserved) {
            expect(() =>
                defineDurableObject({
                    methods: { [name]: () => {} },
                })
            ).toThrow(/reserved/u);
        }

        for (const name of ["id", "name"]) {
            expect(() =>
                defineDurableObject({
                    methods: { [name]: () => {} },
                })
            ).toThrow(/stub/u);
        }

        // oxlint-disable-next-line unicorn/no-thenable -- verifying the guard for this reserved name is intentional.
        const thenName = "then";

        expect(() =>
            defineDurableObject({
                methods: { [thenName]: () => {} },
            })
        ).toThrow(/thenable/u);
    });

    it("defaults vars to undefined when the definition has none", async () => {
        const Bare = defineDurableObject({
            methods: {
                read: (ctx) => ctx.vars,
            },
        });

        await expect(new Bare(state(), env).read()).resolves.toBeUndefined();
    });

    it("passes the state and env to a vars factory without cloning its result", async () => {
        const seen: unknown[] = [];

        const Factory = defineDurableObject({
            vars: (doState: DurableObjectState, doEnv: TestEnv) => {
                seen.push(doState, doEnv);

                return { greet: () => `hi, ${doEnv.GREETING}` };
            },
            methods: {
                greet: (ctx) => ctx.vars.greet(),
            },
        });

        const test = createTestDoCtx(Factory, { env });

        await expect(test.call("greet")).resolves.toBe("hi, hello");
        expect(test.ctx.state).toBe(seen[0]);
        expect(seen[1]).toBe(env);
    });

    it("stores the source definition on the compiled class", () => {
        const vars = (): CounterVars => ({ hits: 0 });

        const methods = {
            hit: (ctx: DoContext<TestEnv, CounterVars>) => ctx.vars.hits,
        };

        const Compiled = defineDurableObject({ vars, methods });
        const compiled = Compiled[DO_DEFINITION];

        const descriptor = Object.getOwnPropertyDescriptor(
            Compiled,
            DO_DEFINITION
        );

        expect(compiled?.vars).toBe(vars);
        expect(compiled?.methods).toBe(methods);
        expect(descriptor).toBeDefined();
        expect(descriptor?.enumerable).toBeFalsy();
    });
});
