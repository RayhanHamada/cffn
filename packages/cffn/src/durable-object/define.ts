import { DurableObject } from "cloudflare:workers";

import {
    DO_DEFINITION,
    type DO_METHODS,
    type DoHandler,
    type DoMethodEntry,
    type DoMethods,
    type DoPublicMethods,
    invokeMethod,
} from "./rpc.ts";
import {
    type DoStub,
    type DoStubTarget,
    type DurableObjectNamespaceLike,
    resolveDoStub,
} from "./stub.ts";

/**
 * The current Durable Object's context, passed to every handler in a
 * definition.
 *
 * This is not the Workers `ExecutionContext`: that object is the `ctx` a
 * Worker entrypoint receives. A handler's `ctx` is this interface, and the
 * raw Cloudflare state it wraps is `ctx.state`.
 */
export interface DoContext<Env, Vars> {
    /**
     * The underlying Cloudflare `DurableObjectState`.
     *
     * Named `ctx.state` inside a handler because the handler argument is itself
     * called `ctx`.
     */
    readonly state: DurableObjectState;
    /** The Worker environment bindings for this instance. */
    readonly env: Env;
    /** The Durable Object ID (`ctx.id`). */
    readonly id: DurableObjectId;
    /** The transactional storage handle (`ctx.storage`). */
    readonly storage: DurableObjectStorage;
    /**
     * Per-instance vars created by the definition's `vars`.
     *
     * This value is lost when the instance is evicted or hibernates. Persist
     * anything that must survive in `storage`.
     */
    readonly vars: Vars;
}

/** WebSocket event handlers for hibernatable WebSockets. */
export interface DoWebSocketHandlers<Ctx> {
    readonly message?: DoHandler<
        Ctx,
        [ws: WebSocket, message: string | ArrayBuffer],
        void
    >;
    readonly close?: DoHandler<
        Ctx,
        [ws: WebSocket, code: number, reason: string, wasClean: boolean],
        void
    >;
    readonly error?: DoHandler<Ctx, [ws: WebSocket, error: unknown], void>;
}

/**
 * Per-instance state, recreated for every instance.
 *
 * - A plain value (recommended: an object) is deep-cloned with
 *   `structuredClone` for every instance, so instances never share mutable
 *   state. It must be structured-cloneable: no functions, class instances,
 *   or host objects.
 * - A factory `(state, env) => Vars` is called once per instance and may build
 *   anything, including functions, classes, or `WeakMap`s.
 *
 * Either form is discarded when the instance is evicted or hibernates.
 */
export type DoVars<Env, Vars> =
    | Vars
    | ((this: void, state: DurableObjectState, env: Env) => Vars);

/** A functional Durable Object definition. */
export interface DoDefinition<
    Env,
    Vars,
    Methods extends DoMethods<DoContext<Env, Vars>>,
> {
    readonly methods: Methods;
    /** Creates per-instance state. See {@link DoVars}. */
    readonly vars?: DoVars<Env, Vars>;
    /**
     * Runs inside `DurableObjectState.blockConcurrencyWhile(...)` before any RPC, alarm,
     * fetch, or WebSocket event is handled.
     */
    readonly init?: DoHandler<DoContext<Env, Vars>, [], void>;
    /** Alias for {@link init}; `init` wins when both are provided. */
    readonly setup?: DoHandler<DoContext<Env, Vars>, [], void>;
    /** Handles scheduled alarms. */
    readonly alarm?: DoHandler<
        DoContext<Env, Vars>,
        [alarmInfo: AlarmInvocationInfo | undefined],
        void
    >;
    /** Handles HTTP requests sent to `stub.fetch(...)`. */
    readonly fetch?: DoHandler<
        DoContext<Env, Vars>,
        [request: Request],
        Response
    >;
    /**
     * Handles inbound raw TCP connections opened with `stub.connect(...)`.
     *
     * Raw TCP is a public beta feature of the Workers runtime.
     */
    readonly connect?: DoHandler<DoContext<Env, Vars>, [socket: Socket], void>;
    /** Handles hibernatable WebSocket events. */
    readonly websocket?: DoWebSocketHandlers<DoContext<Env, Vars>>;
}

/** The definition stored on a compiled class. */
export type CompiledDoDefinition<
    Env,
    Vars,
    Methods extends DoMethods<DoContext<Env, Vars>>,
> = Omit<DoDefinition<Env, Vars, Methods>, "methods"> & {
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
 * recover its environment, vars, and method types from the value.
 */
export interface DoClass<
    Env,
    Vars,
    Methods extends DoMethods<DoContext<Env, Vars>>,
> {
    new (ctx: DurableObjectState, env: Env): DoInstance<Env, Methods>;
    readonly prototype: DoInstance<Env, Methods>;
    readonly [DO_DEFINITION]?: CompiledDoDefinition<Env, Vars, Methods>;
    /**
     * Returns a typed stub for this Durable Object from any namespace shape.
     *
     * ```ts
     * const counter = Counter.stub(env.COUNTER, "global");
     * const hits = await counter.increment(1);
     * ```
     */
    readonly stub: (
        namespace: DurableObjectNamespaceLike,
        target: DoStubTarget,
        options?: DurableObjectNamespaceGetDurableObjectOptions
    ) => DoStub<DoInstance<Env, Methods>>;
}

/** A compiled class with its concrete parameters erased for generic helpers. */
export interface AnyDoClass {
    new (ctx: DurableObjectState, env: never): Rpc.DurableObjectBranded;
    readonly prototype: Rpc.DurableObjectBranded;
    readonly [DO_DEFINITION]?: unknown;
}

/** Extracts the environment type from a compiled Durable Object class. */
export type ClassEnv<Class> =
    Class extends DoClass<infer Env, infer _Vars, infer _Methods> ? Env : never;

/** Extracts the vars type from a compiled Durable Object class. */
export type ClassVars<Class> =
    Class extends DoClass<infer _Env, infer Vars, infer _Methods>
        ? Vars
        : never;

/** Extracts the methods map from a compiled Durable Object class. */
export type ClassMethods<Class> =
    Class extends DoClass<infer _Env, infer _Vars, infer Methods>
        ? Methods
        : never;

/**
 * Call signatures for {@link defineDurableObject}.
 *
 * Because TypeScript cannot partially infer type arguments, `Env` is inferred
 * from the definition (for example an annotated handler context) and otherwise
 * defaults to `Cloudflare.Env`.
 */
export type DefineDurableObject = <
    Env = Cloudflare.Env,
    Vars = undefined,
    const Methods extends DoMethods<DoContext<Env, Vars>> = DoMethods<
        DoContext<Env, Vars>
    >,
>(
    definition: DoDefinition<Env, Vars, Methods>
) => DoClass<Env, Vars, Methods>;

const cloneVars = <Value>(value: Value): Value => {
    try {
        return structuredClone(value);
    } catch (error) {
        throw new Error(
            "cffn: `vars` was given as a value but is not structured-cloneable. Use a factory instead: `vars: (state, env) => ({...})`.",
            { cause: error }
        );
    }
};

/**
 * Resolves a definition's `vars` source for one instance.
 *
 * Value sources are deep-cloned per instance so separate instances in the same
 * isolate cannot share mutable state.
 */
export const resolveVars = <Env, Vars>(
    source: DoVars<Env, Vars> | undefined,
    state: DurableObjectState,
    env: Env
): Vars => {
    if (source === undefined) {
        return undefined as Vars;
    }

    if (typeof source === "function") {
        const factory = source as (state: DurableObjectState, env: Env) => Vars;

        return factory(state, env);
    }

    return cloneVars(source);
};

const RESERVED_METHOD_NAMES: Readonly<Record<string, boolean>> = {
    alarm: true,
    connect: true,
    constructor: true,
    dup: true,
    fetch: true,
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
                `cffn: "${name}" is reserved by Cloudflare Durable Objects and cannot be used as an RPC method. Use the definition-level fetch, connect, alarm, or websocket fields for lifecycle events.`
            );
        }
    }
};

interface RuntimeState<Env, Vars> {
    readonly context: DoContext<Env, Vars>;
    readonly ready: Promise<void>;
}

const compile = <Env, Vars, Methods extends DoMethods<DoContext<Env, Vars>>>(
    definition: DoDefinition<Env, Vars, Methods>
): DoClass<Env, Vars, Methods> => {
    const { methods } = definition;
    assertValidMethodNames(Object.keys(methods));

    const varsSource = definition.vars;

    if (typeof varsSource !== "function" && varsSource !== undefined) {
        // Fail at module load rather than on first construction for templates
        // that could never be cloned per instance.
        cloneVars(varsSource);
    }

    const initHandler = definition.init ?? definition.setup;
    const alarmHandler = definition.alarm;
    const fetchHandler = definition.fetch;
    const connectHandler = definition.connect;
    const websocketHandlers = definition.websocket;
    const states = new WeakMap<object, RuntimeState<Env, Vars>>();

    class CompiledDurableObject extends DurableObject<Env> {
        static stub(
            namespace: DurableObjectNamespaceLike,
            target: DoStubTarget,
            options?: DurableObjectNamespaceGetDurableObjectOptions
        ): DoStub<DoInstance<Env, Methods>> {
            return resolveDoStub(namespace, target, options) as DoStub<
                DoInstance<Env, Methods>
            >;
        }

        constructor(ctx: DurableObjectState, env: Env) {
            super(ctx, env);

            const vars = resolveVars(varsSource, ctx, env);

            const context: DoContext<Env, Vars> = {
                state: ctx,
                env,
                id: ctx.id,
                storage: ctx.storage,
                vars,
            };

            const ready = ctx.blockConcurrencyWhile(async () => {
                if (initHandler !== undefined) {
                    await initHandler(context);
                }
            });

            // Initialization errors are re-surfaced through the first handler.
            // Handled here so an idle instance does not emit an unhandled
            // rejection before an RPC arrives.
            void ready.catch(() => {});

            states.set(this, { context, ready });
        }
    }

    const getState = (instance: object): RuntimeState<Env, Vars> => {
        const state = states.get(instance);

        if (state === undefined) {
            throw new Error(
                "cffn: Durable Object method called on an instance that was not constructed by the compiled class."
            );
        }

        return state;
    };

    // Every handler waits for initialization and is invoked detached, with the
    // instance context as its only receiver.
    const defineHandler = (
        name: string,
        invoke: DoMethodEntry<DoContext<Env, Vars>>
    ): void => {
        Object.defineProperty(CompiledDurableObject.prototype, name, {
            configurable: true,
            enumerable: false,
            writable: true,
            async value(this: object, ...args: unknown[]) {
                const state = getState(this);
                await state.ready;

                return await invokeMethod(invoke, state.context, args);
            },
        });
    };

    for (const name of Object.keys(methods)) {
        defineHandler(name, methods[name]);
    }

    if (fetchHandler !== undefined) {
        defineHandler("fetch", fetchHandler);
    }

    if (connectHandler !== undefined) {
        defineHandler("connect", connectHandler);
    }

    if (alarmHandler !== undefined) {
        defineHandler("alarm", alarmHandler);
    }

    const { message, close, error } = websocketHandlers ?? {};

    if (message !== undefined) {
        defineHandler("webSocketMessage", message);
    }

    if (close !== undefined) {
        defineHandler("webSocketClose", close);
    }

    if (error !== undefined) {
        defineHandler("webSocketError", error);
    }

    Object.defineProperty(CompiledDurableObject, DO_DEFINITION, {
        configurable: true,
        value: definition satisfies CompiledDoDefinition<Env, Vars, Methods>,
    });

    return CompiledDurableObject as unknown as DoClass<Env, Vars, Methods>;
};

const defineDurableObjectImpl = (definition: unknown): unknown =>
    compile(
        definition as DoDefinition<
            unknown,
            unknown,
            DoMethods<DoContext<unknown, unknown>>
        >
    );

/**
 * Defines a Durable Object from a functional definition.
 *
 * ```ts
 * export const Counter = defineDurableObject({
 *   vars: { hits: 0 },
 *   methods: {
 *     hit(ctx) {
 *       ctx.vars.hits++;
 *       return ctx.vars.hits;
 *     },
 *   },
 * });
 * ```
 *
 * `Env` defaults to `Cloudflare.Env`, so generated Worker binding types apply
 * without a type argument. To use a different environment type, annotate a
 * handler context (for example `init: (ctx: DoContext<MyEnv, MyVars>) => ...`)
 * or annotate both the `env` parameter and the return type of a `vars`
 * factory. Passing only `Env` as a type argument is not supported by
 * TypeScript's inference: the remaining generics fall back to their defaults.
 *
 * The returned class extends `DurableObject<Env>` and can be exported from a
 * Worker module as a Durable Object binding target.
 */
export const defineDurableObject =
    defineDurableObjectImpl as unknown as DefineDurableObject;
