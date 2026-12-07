/** A value accepted by the Workers RPC structured-clone boundary. */
export type DoSerializable<Value> = Rpc.Serializable<Value>;

/**
 * A Durable Object RPC handler. The generated Durable Object injects `doCtx`
 * as the first argument; callers only supply the remaining arguments.
 */
export type DoHandler<Ctx, Args extends unknown[], Result> = (
    doCtx: Ctx,
    ...args: Args
) => Result | Promise<Result>;

/**
 * A middleware function that runs around an RPC handler.
 *
 * `args` contains the arguments after `doCtx`. Calling `next()` continues the
 * chain; calling `next(replacementArgs)` replaces the arguments seen by the
 * remaining middleware and the handler.
 */
export type RpcMiddleware<Ctx = unknown> = (
    doCtx: Ctx,
    args: readonly unknown[],
    next: (args?: readonly unknown[]) => Promise<unknown>
) => unknown;

/**
 * A schema used to validate and optionally transform RPC arguments before the
 * handler (or any user middleware) runs.
 *
 * The function form may return a replacement argument tuple. Throwing rejects
 * the RPC call.
 */
export type RpcSchema<Args extends unknown[] = unknown[]> =
    | ((args: readonly unknown[]) => Args | Promise<Args>)
    | {
          parse: (args: readonly unknown[]) => Args | Promise<Args>;
      };

/** Options accepted by {@link rpc}. */
export interface RpcOptions<Ctx = unknown, Args extends unknown[] = never[]> {
    /** Middleware to run before the handler, outermost first. */
    readonly middleware?: readonly RpcMiddleware<Ctx>[];
    /** Input validation/normalization applied before middleware runs. */
    readonly schema?: RpcSchema<Args>;
}

/** Anything accepted as a variadic enhancer by {@link rpc}. */
export type RpcInput<Ctx = unknown, Args extends unknown[] = never[]> =
    | RpcMiddleware<Ctx>
    | RpcOptions<Ctx, Args>;

const RPC_DEFINITION: unique symbol = Symbol.for("cffn.rpc.definition");

/** Phantom property used to recover methods from a compiled instance. */
export const DO_METHODS: unique symbol = Symbol.for(
    "cffn.durableObject.methods"
);

/** Marks compiled class values with their normalized definition. */
export const DO_DEFINITION: unique symbol = Symbol.for(
    "cffn.durableObject.definition"
);

/**
 * A wrapped RPC handler produced by {@link rpc}. Definitions preserve the
 * handler's argument and return types while carrying middleware and schema
 * config for the generated Durable Object.
 */
export interface RpcDefinition<Ctx, Args extends unknown[], Result> {
    readonly [RPC_DEFINITION]: true;
    readonly handler: DoHandler<Ctx, Args, Result>;
    readonly middleware: readonly RpcMiddleware<Ctx>[];
    readonly schema?: RpcSchema<Args>;
}

/**
 * The erased shape used to accept any {@link RpcDefinition} in a methods
 * record without widening the public method signature.
 *
 * @internal
 */
export interface RpcDefinitionLike<Ctx> {
    readonly [RPC_DEFINITION]: true;
    readonly handler: (doCtx: Ctx, ...args: never[]) => unknown;
    readonly middleware: readonly RpcMiddleware<Ctx>[];
    readonly schema?: RpcSchema;
}

/** A method entry in a Durable Object definition. */
export type DoMethodEntry<Ctx> =
    | ((doCtx: Ctx, ...args: never[]) => unknown)
    | RpcDefinitionLike<Ctx>;

/** A map of method names to plain handlers or {@link rpc} definitions. */
export type DoMethods<Ctx> = Record<string, DoMethodEntry<Ctx>>;

/** The callable surface of one method, with `doCtx` removed and the result awaited. */
export type DoPublicMethod<Entry> =
    Entry extends RpcDefinition<never, infer Args, infer Result>
        ? (...args: Args) => Promise<Awaited<Result>>
        : Entry extends (doCtx: never, ...args: infer Args) => infer Result
          ? (...args: Args) => Promise<Awaited<Result>>
          : never;

/** Maps a methods record to its public RPC surface. */
export type DoPublicMethods<Methods> = {
    [Key in keyof Methods]: DoPublicMethod<Methods[Key]>;
};

/** An `rpc` function bound to a concrete context type, used by `methods` factories. */
export type BoundRpc<Ctx> = <Args extends unknown[], Result>(
    handler: DoHandler<Ctx, Args, Result>,
    ...inputs: readonly RpcInput<Ctx, Args>[]
) => RpcDefinition<Ctx, Args, Result>;

/** @internal */
export const isRpcDefinition = <Ctx>(
    entry: DoMethodEntry<Ctx>
): entry is RpcDefinitionLike<Ctx> =>
    typeof entry === "object" && entry !== null && entry[RPC_DEFINITION];

const parseWithSchema = async (
    schema: RpcSchema,
    args: readonly unknown[]
): Promise<unknown[]> => {
    const parsed =
        typeof schema === "function" ? schema(args) : schema.parse(args);

    return await parsed;
};

/**
 * Wraps an RPC handler so it can carry middleware and a schema.
 *
 * ```ts
 * methods: {
 *   add: rpc((doCtx, a: number, b: number) => a + b, {
 *     middleware: [logging()],
 *   }),
 * }
 * ```
 *
 * When used directly inside `methods`, annotate `doCtx` or use the
 * `methods: (rpc) => ({...})` factory form to keep `doCtx` contextually typed.
 */
export const rpc = <
    Ctx = unknown,
    Args extends unknown[] = never[],
    Result = unknown,
>(
    handler: DoHandler<Ctx, Args, Result>,
    ...inputs: readonly RpcInput<Ctx, Args>[]
): RpcDefinition<Ctx, Args, Result> => {
    const middleware: RpcMiddleware<Ctx>[] = [];
    let schema: RpcSchema<Args> | undefined;

    for (const input of inputs) {
        if (typeof input === "function") {
            middleware.push(input);
            continue;
        }

        if (input.middleware !== undefined) {
            middleware.push(...input.middleware);
        }

        const { schema: inputSchema } = input;

        if (inputSchema !== undefined) {
            schema = inputSchema;
        }
    }

    return {
        [RPC_DEFINITION]: true,
        handler,
        middleware,
        schema,
    };
};

/**
 * Composes middleware into one reusable middleware.
 *
 * ```ts
 * const guarded = withMiddleware(requireUser(), logCall());
 * methods: { add: rpc(handler, guarded) }
 * ```
 */
export const withMiddleware =
    <Ctx = unknown>(
        ...middleware: readonly RpcMiddleware<Ctx>[]
    ): RpcMiddleware<Ctx> =>
    async (doCtx, args, next) => {
        const run = async (
            index: number,
            currentArgs: readonly unknown[]
        ): Promise<unknown> => {
            const current = middleware[index];

            if (current === undefined) {
                return await next(currentArgs);
            }

            return await current(
                doCtx,
                currentArgs,
                async (nextArgs) =>
                    await run(index + 1, nextArgs ?? currentArgs)
            );
        };

        return await run(0, args);
    };

/**
 * Creates middleware that validates and normalizes RPC arguments.
 *
 * ```ts
 * const parseAddArgs = withSchema((args) => {
 *   if (args.length !== 2) {
 *     throw new Error("Expected two arguments");
 *   }
 *   return [Number(args[0]), Number(args[1])] as [number, number];
 * });
 * ```
 */
export const withSchema =
    (schema: RpcSchema): RpcMiddleware =>
    async (_doCtx, args, next) => {
        const parsed = await parseWithSchema(schema, args);

        return await next(parsed);
    };

/**
 * Calls an erased handler with runtime arguments.
 *
 * The cast is required because handlers are stored with `never[]` parameters
 * so that any concrete handler signature remains assignable.
 */
const invokeHandler = async <Ctx>(
    handler: (doCtx: Ctx, ...args: never[]) => unknown,
    doCtx: Ctx,
    args: readonly unknown[]
): Promise<unknown> => {
    const callable = handler as unknown as (
        doCtx: Ctx,
        ...args: unknown[]
    ) => unknown;

    return await callable(doCtx, ...args);
};

/** @internal */
export const resolveMethods = <Ctx, Methods extends DoMethods<Ctx>>(
    methods: Methods | ((rpcFunction: BoundRpc<Ctx>) => Methods)
): Methods => {
    if (typeof methods !== "function") {
        return methods;
    }

    const bound = rpc as unknown as BoundRpc<Ctx>;

    return methods(bound);
};

/**
 * Executes one method entry, applying its schema then middleware chain.
 */
export const runRpc = async <Ctx, Result>(
    entry: DoMethodEntry<Ctx>,
    doCtx: Ctx,
    args: readonly unknown[]
): Promise<Result> => {
    if (!isRpcDefinition(entry)) {
        return (await invokeHandler(entry, doCtx, args)) as Result;
    }

    let initialArgs = args;

    if (entry.schema !== undefined) {
        initialArgs = await parseWithSchema(entry.schema, args);
    }

    const run = async (
        index: number,
        currentArgs: readonly unknown[]
    ): Promise<unknown> => {
        const current = entry.middleware[index];

        if (current === undefined) {
            return await invokeHandler(entry.handler, doCtx, currentArgs);
        }

        return await current(
            doCtx,
            currentArgs,
            async (nextArgs) => await run(index + 1, nextArgs ?? currentArgs)
        );
    };

    return (await run(0, initialArgs)) as Result;
};
