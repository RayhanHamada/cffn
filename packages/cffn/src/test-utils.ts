import {
    type AnyDoClass,
    type ClassEnv,
    type ClassVars,
    type ClassMethods,
    type DoContext,
    type DoDefinition,
    resolveVars,
} from "./define.ts";
import { DO_DEFINITION, invokeMethod } from "./rpc.ts";
import type { DoMethodEntry, DoMethods } from "./rpc.ts";

/** Options for {@link createTestDoCtx}. */
export interface TestDoCtxOptions<Env, Vars> {
    /** Environment bindings passed to handlers. Defaults to `{}`. */
    readonly env?: Env;
    /** A Durable Object ID or name. Defaults to `"test"`. */
    readonly id?: DurableObjectId | string;
    /** Overrides the value produced by the definition's `vars` source. */
    readonly vars?: Vars;
    /** Overrides merged over the in-memory mock state. */
    readonly state?: Partial<DurableObjectState>;
}

/** WebSocket event runners exposed by {@link TestDoCtx}. */
export interface TestWebSocketHandlers {
    readonly message: (
        ws: WebSocket,
        message: string | ArrayBuffer
    ) => Promise<void>;
    readonly close: (
        ws: WebSocket,
        code: number,
        reason: string,
        wasClean: boolean
    ) => Promise<void>;
    readonly error: (ws: WebSocket, error: unknown) => Promise<void>;
}

type MethodArgs<Entry> = Entry extends (
    ctx: never,
    ...args: infer Args
) => unknown
    ? Args
    : never;

type MethodResult<Entry> = Entry extends (
    ctx: never,
    ...args: never[]
) => infer Result
    ? Awaited<Result>
    : never;

/**
 * A unit-test harness for a compiled Durable Object definition.
 *
 * The harness creates an in-memory `DurableObjectState`, runs `init`/`setup`
 * the same way the real class does, and exposes runners for every handler.
 */
export interface TestDoCtx<
    Env,
    Vars,
    Methods extends DoMethods<DoContext<Env, Vars>>,
> {
    /** The context handed to handlers, including the mock `DurableObjectState`. */
    readonly ctx: DoContext<Env, Vars>;
    readonly env: Env;
    readonly vars: Vars;
    /** Resolves after `init`/`setup` completes; rejects if it throws. */
    readonly ready: Promise<void>;
    /** Invokes an RPC method by name. */
    readonly call: <Key extends keyof Methods & string>(
        name: Key,
        ...args: MethodArgs<Methods[Key]>
    ) => Promise<MethodResult<Methods[Key]>>;
    /** Invokes the definition's alarm handler. */
    readonly alarm: (alarmInfo?: AlarmInvocationInfo) => Promise<void>;
    /** Invokes the definition's fetch handler. */
    readonly fetch: (request: Request) => Promise<Response>;
    /** Invokes the definition's connect handler. */
    readonly connect: (socket: Socket) => Promise<void>;
    /** Invokes the definition's WebSocket handlers. */
    readonly websocket: TestWebSocketHandlers;
}

/** Call signatures for {@link createTestDoCtx}. */
export interface CreateTestDoCtx {
    /**
     * Creates a harness from a definition object.
     */
    <Env, Vars, Methods extends DoMethods<DoContext<Env, Vars>>>(
        definition: DoDefinition<Env, Vars, Methods>,
        options?: TestDoCtxOptions<Env, Vars>
    ): TestDoCtx<Env, Vars, Methods>;

    /**
     * Creates a harness from a class returned by `defineDurableObject`.
     *
     * ```ts
     * const test = createTestDoCtx(Counter, { env });
     * await test.call("increment", 1);
     * ```
     */
    <Class extends AnyDoClass>(
        doClass: Class,
        options?: TestDoCtxOptions<ClassEnv<Class>, ClassVars<Class>>
    ): TestDoCtx<ClassEnv<Class>, ClassVars<Class>, ClassMethods<Class>>;
}

/** @internal */
export interface MockDoState extends DurableObjectState {
    readonly pending: Promise<unknown>[];
    readonly sockets: Set<WebSocket>;
}

const createTestId = (name: string): DurableObjectId => ({
    toString: () => name,
    equals: (other) => other.toString() === name,
    name,
});

const createTestStorage = (): DurableObjectStorage => {
    const values = new Map<string, unknown>();
    let alarm: number | null = null;

    const get = async (keyOrKeys: string | string[]): Promise<unknown> => {
        if (Array.isArray(keyOrKeys)) {
            const result = new Map<string, unknown>();

            for (const key of keyOrKeys) {
                if (values.has(key)) {
                    result.set(key, values.get(key));
                }
            }

            return result;
        }

        return values.get(keyOrKeys);
    };

    const put = async (
        keyOrEntries: string | Record<string, unknown>,
        value?: unknown
    ): Promise<void> => {
        if (typeof keyOrEntries === "string") {
            values.set(keyOrEntries, value);

            return;
        }

        for (const [key, entry] of Object.entries(keyOrEntries)) {
            values.set(key, entry);
        }
    };

    const remove = async (
        keyOrKeys: string | string[]
    ): Promise<boolean | number> => {
        if (Array.isArray(keyOrKeys)) {
            let removed = 0;

            for (const key of keyOrKeys) {
                if (values.delete(key)) {
                    removed++;
                }
            }

            return removed;
        }

        return values.delete(keyOrKeys);
    };

    const getAlarm = async (): Promise<number | null> => alarm;

    const setAlarm = async (scheduledTime: number | Date): Promise<void> => {
        alarm =
            scheduledTime instanceof Date
                ? scheduledTime.getTime()
                : scheduledTime;
    };

    const deleteAlarm = async (): Promise<void> => {
        alarm = null;
    };

    const list = async (
        options: DurableObjectListOptions = {}
    ): Promise<Map<string, unknown>> => {
        const { end, limit, prefix, reverse, start, startAfter } = options;
        let keys = [...values.keys()].toSorted();

        if (prefix !== undefined) {
            keys = keys.filter((key) => key.startsWith(prefix));
        }

        if (start !== undefined) {
            keys = keys.filter((key) => key >= start);
        }

        if (startAfter !== undefined) {
            keys = keys.filter((key) => key > startAfter);
        }

        if (end !== undefined) {
            keys = keys.filter((key) => key < end);
        }

        if (reverse === true) {
            keys.reverse();
        }

        if (limit !== undefined) {
            keys = keys.slice(0, limit);
        }

        const result = new Map<string, unknown>();

        for (const key of keys) {
            result.set(key, values.get(key));
        }

        return result;
    };

    // The operation signatures are intentionally shared with storage; the
    // cast bridges the overloaded platform interface at this test boundary.
    const transaction = {
        get,
        put,
        delete: remove,
        list,
        getAlarm,
        setAlarm,
        deleteAlarm,
        rollback: () => {},
    } as unknown as DurableObjectTransaction;

    // SQL, sync KV, and bookmarks are intentionally absent. The cast is the
    // boundary between the minimal test implementation and the full platform
    // interface; unsupported members throw when touched.
    const storage: DurableObjectStorage = {
        get,
        put,
        delete: remove,
        list,
        deleteAll: async () => {
            values.clear();
            alarm = null;
        },
        transaction: async (
            closure: (txn: DurableObjectTransaction) => Promise<unknown>
        ): Promise<unknown> => await closure(transaction),
        getAlarm,
        setAlarm,
        deleteAlarm,
        sync: async () => {},
        transactionSync: <Result>(closure: () => Result): Result => closure(),
    } as unknown as DurableObjectStorage;

    return storage;
};

/**
 * Creates an in-memory `DurableObjectState` for unit tests.
 *
 * Storage is a minimal key/value implementation; SQL, facets, and bookmarks
 * are not implemented.
 */
export const createMockDurableObjectState = (
    id: DurableObjectId = createTestId("test")
): MockDoState => {
    const pending: Promise<unknown>[] = [];
    const sockets = new Set<WebSocket>();
    const socketTags = new WeakMap<WebSocket, readonly string[]>();
    const storage = createTestStorage();

    const state = {
        id,
        storage,
        pending,
        sockets,
        waitUntil: (promise: Promise<unknown>) => {
            pending.push(promise);
        },
        blockConcurrencyWhile: async <Result>(
            callback: () => Promise<Result>
        ): Promise<Result> => await callback(),
        acceptWebSocket: (ws: WebSocket, tags: string[] = []) => {
            sockets.add(ws);
            socketTags.set(ws, tags);
        },
        getWebSockets: (tag?: string) =>
            tag === undefined
                ? [...sockets]
                : [...sockets].filter(
                      (ws) => socketTags.get(ws)?.includes(tag) === true
                  ),
        getTags: (ws: WebSocket) => [...(socketTags.get(ws) ?? [])],
        setWebSocketAutoResponse: () => {},
        getWebSocketAutoResponse: () => null,
        getWebSocketAutoResponseTimestamp: () => null,
        setHibernatableWebSocketEventTimeout: () => {},
        getHibernatableWebSocketEventTimeout: () => null,
        abort: () => {
            throw new Error(
                "cffn: abort() is not implemented by the test state."
            );
        },
    };

    return state as unknown as MockDoState;
};

const isClassValue = (value: unknown): value is AnyDoClass =>
    typeof value === "function";

interface DefinitionInput {
    readonly methods: unknown;
}

/**
 * Reads the normalized definition from a compiled class or returns the
 * definition object unchanged.
 */
const extractDefinition = (input: unknown): DefinitionInput => {
    if (isClassValue(input)) {
        const definition = input[DO_DEFINITION];

        if (definition === undefined) {
            throw new Error(
                "cffn: the provided class was not created by defineDurableObject()."
            );
        }

        return definition as DefinitionInput;
    }

    return input as DefinitionInput;
};

const createTestDoCtxImpl = (
    input: unknown,
    options: TestDoCtxOptions<unknown, unknown> = {}
): TestDoCtx<unknown, unknown, DoMethods<DoContext<unknown, unknown>>> => {
    const definition = extractDefinition(input) as DoDefinition<
        unknown,
        unknown,
        DoMethods<DoContext<unknown, unknown>>
    >;

    const { methods } = definition;

    const {
        env: optionEnv,
        id: optionId,
        vars: optionVars,
        state: optionState,
    } = options;

    let id: DurableObjectId;

    if (optionId === undefined) {
        id = createTestId("test");
    } else if (typeof optionId === "string") {
        id = createTestId(optionId);
    } else {
        id = optionId;
    }

    const baseState = createMockDurableObjectState(id);

    const state =
        optionState === undefined
            ? baseState
            : Object.assign(baseState, optionState);

    const env = optionEnv ?? {};

    const vars = Object.hasOwn(options, "vars")
        ? optionVars
        : resolveVars(definition.vars, state, env as unknown);

    const ctx: DoContext<unknown, unknown> = {
        ctx: state,
        env,
        id: state.id,
        storage: state.storage,
        vars,
    };

    const initHandler = definition.init ?? definition.setup;

    const ready = state.blockConcurrencyWhile(async () => {
        if (initHandler !== undefined) {
            await initHandler(ctx);
        }
    });

    void ready.catch(() => {});

    const call = async (name: string, ...args: unknown[]): Promise<unknown> => {
        const entry = methods[name] as
            | DoMethodEntry<DoContext<unknown, unknown>>
            | undefined;

        if (entry === undefined) {
            throw new Error(`cffn: unknown RPC method "${name}".`);
        }

        await ready;

        return await invokeMethod(entry, ctx, args);
    };

    // Handlers are copied into locals before the call. Calling
    // `definition.alarm(ctx, ...)` would pass the definition object as `this`,
    // but the compiled class invokes every handler detached, so `this` is
    // `undefined` there. Copying keeps the harness faithful.
    const alarm = async (alarmInfo?: AlarmInvocationInfo): Promise<void> => {
        const handler = definition.alarm;

        if (handler === undefined) {
            throw new Error("cffn: no alarm handler is defined.");
        }

        await ready;
        await handler(ctx, alarmInfo);
    };

    const fetch = async (request: Request): Promise<Response> => {
        const handler = definition.fetch;

        if (handler === undefined) {
            throw new Error("cffn: no fetch handler is defined.");
        }

        await ready;

        return await handler(ctx, request);
    };

    const connect = async (socket: Socket): Promise<void> => {
        const handler = definition.connect;

        if (handler === undefined) {
            throw new Error("cffn: no connect handler is defined.");
        }

        await ready;
        await handler(ctx, socket);
    };

    const websocket: TestWebSocketHandlers = {
        message: async (ws, message) => {
            const handler = definition.websocket?.message;

            if (handler === undefined) {
                throw new Error(
                    "cffn: no WebSocket message handler is defined."
                );
            }

            await ready;
            await handler(ctx, ws, message);
        },
        close: async (ws, code, reason, wasClean) => {
            const handler = definition.websocket?.close;

            if (handler === undefined) {
                throw new Error("cffn: no WebSocket close handler is defined.");
            }

            await ready;
            await handler(ctx, ws, code, reason, wasClean);
        },
        error: async (ws, error) => {
            const handler = definition.websocket?.error;

            if (handler === undefined) {
                throw new Error("cffn: no WebSocket error handler is defined.");
            }

            await ready;
            await handler(ctx, ws, error);
        },
    };

    return {
        ctx,
        env,
        vars,
        ready,
        call,
        alarm,
        fetch,
        connect,
        websocket,
    };
};

/**
 * Creates a lightweight unit-test harness for a Durable Object definition or
 * a class returned by `defineDurableObject`.
 *
 * ```ts
 * const test = createTestDoCtx(Counter, { env: { GREETING: "hi" } });
 * await test.call("increment", 2);
 * expect(test.vars.count).toBe(2);
 * ```
 */
export const createTestDoCtx =
    createTestDoCtxImpl as unknown as CreateTestDoCtx;
