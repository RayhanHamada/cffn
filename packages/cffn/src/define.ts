import { DurableObject } from "cloudflare:workers";

import type { DO_METHODS } from "./rpc.ts";
import {
    type BoundRpc,
    DO_DEFINITION,
    type DoMethods,
    type DoPublicMethods,
    resolveMethods,
    runRpc,
} from "./rpc.ts";

/** The per-instance context passed to every handler in a definition. */
export interface DoContext<Env, Memory> {
    /** The underlying Cloudflare Durable Object state. */
    readonly ctx: DurableObjectState;
    /** The Worker environment bindings for this instance. */
    readonly env: Env;
    /** The Durable Object ID (`ctx.id`). */
    readonly id: DurableObjectId;
    /** The transactional storage handle (`ctx.storage`). */
    readonly storage: DurableObjectStorage;
    /**
     * Per-instance memory created by the definition's `memory` factory.
     *
     * This value is lost when the instance is evicted or hibernates. Persist
     * anything that must survive in `storage`.
     */
    readonly memory: Memory;
}

/** WebSocket event handlers for hibernatable WebSockets. */
export interface DoWebSocketHandlers<Ctx> {
    readonly message?: (
        doCtx: Ctx,
        ws: WebSocket,
        message: string | ArrayBuffer
    ) => void | Promise<void>;
    readonly close?: (
        doCtx: Ctx,
        ws: WebSocket,
        code: number,
        reason: string,
        wasClean: boolean
    ) => void | Promise<void>;
    readonly error?: (
        doCtx: Ctx,
        ws: WebSocket,
        error: unknown
    ) => void | Promise<void>;
}

/**
 * Per-instance in-memory state.
 *
 * - A plain value (recommended: an object) is deep-cloned with
 *   `structuredClone` for every instance, so instances never share mutable
 *   state. It must be structured-cloneable: no functions, class instances,
 *   or host objects.
 * - A factory `(ctx, env) => Memory` is called once per instance and may build
 *   anything, including functions, classes, or `WeakMap`s.
 *
 * Either form is discarded when the instance is evicted or hibernates.
 */
export type DoMemory<Env, Memory> =
    | Memory
    | ((ctx: DurableObjectState, env: Env) => Memory);

/**
 * A functional Durable Object definition.
 *
 * `methods` may be a plain object, or a factory receiving a context-bound
 * `rpc` helper. The factory form preserves contextual typing for `doCtx` when
 * handlers use {@link rpc}.
 */
export interface DoDefinition<
    Env,
    Memory,
    Methods extends DoMethods<DoContext<Env, Memory>>,
> {
    readonly methods:
        | Methods
        | ((rpc: BoundRpc<DoContext<Env, Memory>>) => Methods);
    /** Creates per-instance in-memory state. See {@link DoMemory}. */
    readonly memory?: DoMemory<Env, Memory>;
    /**
     * Runs inside `ctx.blockConcurrencyWhile(...)` before any RPC, alarm,
     * fetch, or WebSocket event is handled.
     */
    readonly init?: (doCtx: DoContext<Env, Memory>) => void | Promise<void>;
    /** Alias for {@link init}; `init` wins when both are provided. */
    readonly setup?: (doCtx: DoContext<Env, Memory>) => void | Promise<void>;
    /** Handles scheduled alarms. */
    readonly alarm?: (
        doCtx: DoContext<Env, Memory>,
        alarmInfo: AlarmInvocationInfo | undefined
    ) => void | Promise<void>;
    /** Handles HTTP requests sent to `stub.fetch(...)`. */
    readonly fetch?: (
        doCtx: DoContext<Env, Memory>,
        request: Request
    ) => Response | Promise<Response>;
    /** Handles hibernatable WebSocket events. */
    readonly websocket?: DoWebSocketHandlers<DoContext<Env, Memory>>;
}

/**
 * The normalized definition stored on a compiled class. `methods` is always a
 * plain object here, whether the input used the factory form or not.
 */
export type CompiledDoDefinition<
    Env,
    Memory,
    Methods extends DoMethods<DoContext<Env, Memory>>,
> = Omit<DoDefinition<Env, Memory, Methods>, "methods"> & {
    readonly methods: Methods;
};

/** The instance shape of a compiled Durable Object. */
export type DoInstance<Env, Methods> = DurableObject<Env> &
    DoPublicMethods<Methods> & {
        readonly [DO_METHODS]: Methods;
    };

/**
 * A compiled Durable Object class accepted by the Workers binding boundary.
 *
 * The class is decorated with a phantom definition marker so helpers can
 * recover its environment, memory, and method types from the value.
 */
export interface DoClass<
    Env,
    Memory,
    Methods extends DoMethods<DoContext<Env, Memory>>,
> {
    new (ctx: DurableObjectState, env: Env): DoInstance<Env, Methods>;
    readonly prototype: DoInstance<Env, Methods>;
    readonly [DO_DEFINITION]?: CompiledDoDefinition<Env, Memory, Methods>;
}

/** A compiled class with its concrete parameters erased for generic helpers. */
export interface AnyDoClass {
    new (ctx: DurableObjectState, env: never): Rpc.DurableObjectBranded;
    readonly prototype: Rpc.DurableObjectBranded;
    readonly [DO_DEFINITION]?: unknown;
}

/** Extracts the environment type from a compiled Durable Object class. */
export type ClassEnv<Class> =
    Class extends DoClass<infer Env, infer _Memory, infer _Methods>
        ? Env
        : never;

/** Extracts the memory type from a compiled Durable Object class. */
export type ClassMemory<Class> =
    Class extends DoClass<infer _Env, infer Memory, infer _Methods>
        ? Memory
        : never;

/** Extracts the methods map from a compiled Durable Object class. */
export type ClassMethods<Class> =
    Class extends DoClass<infer _Env, infer _Memory, infer Methods>
        ? Methods
        : never;

/** The curried builder returned by {@link defineDurableObject}. */
export interface DefineBuilder<Env> {
    <Memory, const Methods extends DoMethods<DoContext<Env, Memory>>>(
        definition: DoDefinition<Env, Memory, Methods> & {
            readonly memory: DoMemory<Env, Memory>;
        }
    ): DoClass<Env, Memory, Methods>;
    <const Methods extends DoMethods<DoContext<Env, undefined>>>(
        definition: DoDefinition<Env, undefined, Methods> & {
            readonly memory?: undefined;
        }
    ): DoClass<Env, undefined, Methods>;
}

/**
 * Resolves a definition's `memory` source for one instance.
 *
 * Value sources are deep-cloned per instance so separate instances in the same
 * isolate cannot share mutable state.
 */
export const resolveMemory = <Env, Memory>(
    source: DoMemory<Env, Memory> | undefined,
    ctx: DurableObjectState,
    env: Env
): Memory => {
    if (source === undefined) {
        return undefined as Memory;
    }

    if (typeof source === "function") {
        const factory = source as (ctx: DurableObjectState, env: Env) => Memory;

        return factory(ctx, env);
    }

    try {
        return structuredClone(source);
    } catch (error) {
        throw new Error(
            "cffn: `memory` was given as a value but is not structured-cloneable. Use a factory instead: `memory: (ctx, env) => ({...})`.",
            { cause: error }
        );
    }
};

const RESERVED_METHOD_NAMES: Readonly<Record<string, boolean>> = {
    alarm: true,
    connect: true,
    constructor: true,
    dup: true,
    fetch: true,
    id: true,
    name: true,
    webSocketClose: true,
    webSocketError: true,
    webSocketMessage: true,
};

const assertValidMethodNames = (names: readonly string[]): void => {
    for (const name of names) {
        if (name === "id" || name === "name") {
            throw new Error(
                `cffn: "${name}" conflicts with the Durable Object stub's "${name}" property and cannot be used as an RPC method.`
            );
        }

        if (name === "then") {
            throw new Error(
                'cffn: "then" cannot be used as an RPC method because it would make the Durable Object stub thenable.'
            );
        }

        if (RESERVED_METHOD_NAMES[name]) {
            throw new Error(
                `cffn: "${name}" is reserved by Cloudflare Durable Objects and cannot be used as an RPC method. Use the definition-level fetch, alarm, or websocket fields for lifecycle events.`
            );
        }
    }
};

interface RuntimeState<Env, Memory> {
    readonly doCtx: DoContext<Env, Memory>;
    readonly ready: Promise<void>;
}

const compile = <
    Env,
    Memory,
    Methods extends DoMethods<DoContext<Env, Memory>>,
>(
    definition: DoDefinition<Env, Memory, Methods>
): DoClass<Env, Memory, Methods> => {
    const methods = resolveMethods(definition.methods);
    assertValidMethodNames(Object.keys(methods));

    const memorySource = definition.memory;

    if (typeof memorySource !== "function" && memorySource !== undefined) {
        // Fail at module load rather than on first construction for templates
        // that could never be cloned per instance.
        try {
            structuredClone(memorySource);
        } catch (error) {
            throw new Error(
                "cffn: `memory` was given as a value but is not structured-cloneable. Use a factory instead: `memory: (ctx, env) => ({...})`.",
                { cause: error }
            );
        }
    }

    const initHandler = definition.init ?? definition.setup;
    const alarmHandler = definition.alarm;
    const fetchHandler = definition.fetch;
    const websocketHandlers = definition.websocket;
    const states = new WeakMap<object, RuntimeState<Env, Memory>>();

    class CompiledDurableObject extends DurableObject<Env> {
        constructor(ctx: DurableObjectState, env: Env) {
            super(ctx, env);

            const memory = resolveMemory(memorySource, ctx, env);

            const doCtx: DoContext<Env, Memory> = {
                ctx,
                env,
                id: ctx.id,
                storage: ctx.storage,
                memory,
            };

            const ready = ctx.blockConcurrencyWhile(async () => {
                if (initHandler !== undefined) {
                    await initHandler(doCtx);
                }
            });

            // Initialization errors are re-surfaced through the first handler.
            // Handled here so an idle instance does not emit an unhandled
            // rejection before an RPC arrives.
            void ready.catch(() => {});

            states.set(this, { doCtx, ready });
        }
    }

    const getState = (instance: object): RuntimeState<Env, Memory> => {
        const state = states.get(instance);

        if (state === undefined) {
            throw new Error(
                "cffn: Durable Object method called on an instance that was not constructed by the compiled class."
            );
        }

        return state;
    };

    for (const name of Object.keys(methods)) {
        const entry = methods[name];

        Object.defineProperty(CompiledDurableObject.prototype, name, {
            configurable: true,
            enumerable: false,
            writable: true,
            async value(this: object, ...args: unknown[]) {
                const state = getState(this);
                await state.ready;

                return await runRpc(entry, state.doCtx, args);
            },
        });
    }

    if (fetchHandler !== undefined) {
        Object.defineProperty(CompiledDurableObject.prototype, "fetch", {
            configurable: true,
            enumerable: false,
            writable: true,
            async value(this: object, request: Request) {
                const state = getState(this);
                await state.ready;

                return await fetchHandler(state.doCtx, request);
            },
        });
    }

    if (alarmHandler !== undefined) {
        Object.defineProperty(CompiledDurableObject.prototype, "alarm", {
            configurable: true,
            enumerable: false,
            writable: true,
            async value(this: object, alarmInfo?: AlarmInvocationInfo) {
                const state = getState(this);
                await state.ready;

                await alarmHandler(state.doCtx, alarmInfo);
            },
        });
    }

    const websocketMessage = websocketHandlers?.message;

    if (websocketMessage !== undefined) {
        Object.defineProperty(
            CompiledDurableObject.prototype,
            "webSocketMessage",
            {
                configurable: true,
                enumerable: false,
                writable: true,
                async value(
                    this: object,
                    ws: WebSocket,
                    message: string | ArrayBuffer
                ) {
                    const state = getState(this);
                    await state.ready;

                    await websocketMessage(state.doCtx, ws, message);
                },
            }
        );
    }

    const websocketClose = websocketHandlers?.close;

    if (websocketClose !== undefined) {
        Object.defineProperty(
            CompiledDurableObject.prototype,
            "webSocketClose",
            {
                configurable: true,
                enumerable: false,
                writable: true,
                async value(
                    this: object,
                    ws: WebSocket,
                    code: number,
                    reason: string,
                    wasClean: boolean
                ) {
                    const state = getState(this);
                    await state.ready;

                    await websocketClose(
                        state.doCtx,
                        ws,
                        code,
                        reason,
                        wasClean
                    );
                },
            }
        );
    }

    const websocketError = websocketHandlers?.error;

    if (websocketError !== undefined) {
        Object.defineProperty(
            CompiledDurableObject.prototype,
            "webSocketError",
            {
                configurable: true,
                enumerable: false,
                writable: true,
                async value(this: object, ws: WebSocket, error: unknown) {
                    const state = getState(this);
                    await state.ready;

                    await websocketError(state.doCtx, ws, error);
                },
            }
        );
    }

    Object.defineProperty(CompiledDurableObject, DO_DEFINITION, {
        configurable: true,
        value: {
            ...definition,
            methods,
        } satisfies CompiledDoDefinition<Env, Memory, Methods>,
    });

    return CompiledDurableObject as unknown as DoClass<Env, Memory, Methods>;
};

const createBuilder = <Env>(): DefineBuilder<Env> => {
    const define = <Memory, Methods extends DoMethods<DoContext<Env, Memory>>>(
        definition: DoDefinition<Env, Memory, Methods>
    ): DoClass<Env, Memory, Methods> => compile(definition);

    return define;
};

/**
 * Call signatures for {@link defineDurableObject}.
 *
 * The curried form allows an explicit environment type. The direct form uses
 * `Cloudflare.Env` and infers memory and methods from the definition.
 */
export interface DefineDurableObject {
    /** Creates a definition builder for an explicit environment type. */
    <Env = Cloudflare.Env>(): DefineBuilder<Env>;

    /**
     * Defines a Durable Object directly against `Cloudflare.Env`.
     *
     * ```ts
     * export const Counter = defineDurableObject({
     *   memory: { hits: 0 },
     *   methods: {
     *     hit(doCtx) {
     *       doCtx.memory.hits++;
     *       return doCtx.memory.hits;
     *     },
     *   },
     * });
     * ```
     */
    <
        Env = Cloudflare.Env,
        Memory = undefined,
        const Methods extends DoMethods<DoContext<Env, Memory>> = DoMethods<
            DoContext<Env, Memory>
        >,
    >(
        definition: DoDefinition<Env, Memory, Methods>
    ): DoClass<Env, Memory, Methods>;
}

const defineDurableObjectImpl = (definition?: unknown): unknown => {
    if (definition === undefined) {
        return createBuilder<unknown>();
    }

    return compile(
        definition as DoDefinition<
            unknown,
            unknown,
            DoMethods<DoContext<unknown, unknown>>
        >
    );
};

/**
 * Defines a Durable Object from a functional definition.
 *
 * ```ts
 * interface Env { COUNTER: DurableObjectNamespace; }
 *
 * export const Counter = defineDurableObject<Env>()({
 *   memory: { hits: 0 },
 *   methods: {
 *     hit(doCtx) {
 *       doCtx.memory.hits++;
 *       return doCtx.memory.hits;
 *     },
 *   },
 * });
 * ```
 *
 * The returned class extends `DurableObject<Env>` and can be exported from a
 * Worker module as a Durable Object binding target.
 */
export const defineDurableObject =
    defineDurableObjectImpl as unknown as DefineDurableObject;
