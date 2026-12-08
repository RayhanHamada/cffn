/** A value accepted by the Workers RPC structured-clone boundary. */
export type DoSerializable<Value> = Rpc.Serializable<Value>;

/**
 * A Durable Object RPC handler. The generated Durable Object injects `ctx`
 * as the first argument; callers only supply the remaining arguments.
 *
 * Handlers are invoked as plain functions, so `this` is `undefined`; the
 * declared `this: void` makes any use of it a type error.
 */
export type DoHandler<Ctx, Args extends unknown[], Result> = (
    this: void,
    ctx: Ctx,
    ...args: Args
) => Result | Promise<Result>;

/** Phantom property used to recover methods from a compiled instance. */
export const DO_METHODS: unique symbol = Symbol.for(
    "cffn.durableObject.methods"
);

/** Marks compiled class values with their normalized definition. */
export const DO_DEFINITION: unique symbol = Symbol.for(
    "cffn.durableObject.definition"
);

/** A method entry in a Durable Object definition. */
export type DoMethodEntry<Ctx> = (
    this: void,
    ctx: Ctx,
    ...args: never[]
) => unknown;

/** A map of method names to handlers. */
export type DoMethods<Ctx> = Record<string, DoMethodEntry<Ctx>>;

/** The callable surface of one method, with `ctx` removed and the result awaited. */
export type DoPublicMethod<Entry> = Entry extends (
    ctx: never,
    ...args: infer Args
) => infer Result
    ? (...args: Args) => Promise<Awaited<Result>>
    : never;

/** Maps a methods record to its public RPC surface. */
export type DoPublicMethods<Methods> = {
    [Key in keyof Methods]: DoPublicMethod<Methods[Key]>;
};

/**
 * Calls an erased handler with runtime arguments.
 *
 * The cast is required because handlers are stored with `never[]` parameters
 * so that any concrete handler signature remains assignable.
 *
 * @internal
 */
export const invokeMethod = async <Ctx, Result>(
    handler: (ctx: Ctx, ...args: never[]) => unknown,
    ctx: Ctx,
    args: readonly unknown[]
): Promise<Result> => {
    const callable = handler as unknown as (
        ctx: Ctx,
        ...args: unknown[]
    ) => unknown;

    return (await callable(ctx, ...args)) as Result;
};
