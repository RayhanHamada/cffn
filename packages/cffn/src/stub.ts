import type { AnyDoClass } from "./define.ts";
import type { DO_METHODS } from "./rpc.ts";
import type { DoPublicMethods } from "./rpc.ts";

/**
 * A stub target:
 * - `string`: a name resolved through `idFromName`
 * - `DurableObjectId`: used as-is
 * - `{ newUniqueId }`: allocated through `newUniqueId`
 * - `{ idFromString }`: parsed through `idFromString`
 */
export type DoStubTarget =
    | string
    | DurableObjectId
    | { readonly newUniqueId: DurableObjectNamespaceNewUniqueIdOptions }
    | { readonly idFromString: string };

/**
 * The client-side surface of a compiled Durable Object.
 *
 * RPC methods have `doCtx` removed and always return a `Promise` of the
 * handler's awaited result. Reserved Durable Object lifecycle methods are not
 * exposed.
 */
export type DoStubSurface<Methods> = {
    readonly id: DurableObjectId;
    readonly name?: string;
    readonly fetch: (
        input: RequestInfo | URL,
        init?: RequestInit
    ) => Promise<Response>;
    readonly connect: (
        address: SocketAddress | string,
        options?: SocketOptions
    ) => Socket;
} & DoPublicMethods<Methods>;

/** Resolves the RPC-side stub surface for a compiled instance type. */
export type DoStub<Instance> = Instance extends {
    readonly [DO_METHODS]: infer Methods;
}
    ? DoStubSurface<Methods>
    : Instance extends Rpc.DurableObjectBranded
      ? DurableObjectStub<Instance>
      : DurableObjectStub;

/**
 * The subset of `DurableObjectNamespace` used by {@link getDoStub}.
 *
 * This accepts both strongly-typed and `cf workers types`-generated (untyped)
 * namespaces.
 */
export interface DurableObjectNamespaceLike {
    readonly idFromName: (name: string) => DurableObjectId;
    readonly newUniqueId?: (
        options?: DurableObjectNamespaceNewUniqueIdOptions
    ) => DurableObjectId;
    readonly idFromString?: (id: string) => DurableObjectId;
    readonly get: (
        id: DurableObjectId,
        options?: DurableObjectNamespaceGetDurableObjectOptions
    ) => unknown;
}

/** Call signatures for {@link getDoStub}. */
export interface GetDoStub {
    /**
     * Returns a typed stub from a namespace whose instance type is known.
     */
    <Instance extends Rpc.DurableObjectBranded>(
        namespace: DurableObjectNamespace<Instance>,
        target: DoStubTarget,
        options?: DurableObjectNamespaceGetDurableObjectOptions
    ): DoStub<Instance>;

    /**
     * Returns a typed stub for a compiled class, even when the namespace
     * binding itself is untyped.
     *
     * ```ts
     * const counter = getDoStub(Counter, env.COUNTER, "global");
     * await counter.increment(1);
     * ```
     */
    <Class extends AnyDoClass>(
        doClass: Class,
        namespace: DurableObjectNamespaceLike,
        target: DoStubTarget,
        options?: DurableObjectNamespaceGetDurableObjectOptions
    ): DoStub<InstanceType<Class>>;
}

const getDoStubImpl = (
    first: AnyDoClass | DurableObjectNamespaceLike,
    second: DoStubTarget | DurableObjectNamespaceLike,
    third?: DoStubTarget | DurableObjectNamespaceGetDurableObjectOptions,
    fourth?: DurableObjectNamespaceGetDurableObjectOptions
): DoStub<unknown> => {
    const isClassForm = typeof first === "function";

    // Overload resolution guarantees the argument positions; cast at this
    // dispatch boundary so both call forms share one implementation.
    const namespace = (
        isClassForm ? second : first
    ) as DurableObjectNamespaceLike;

    const target = (isClassForm ? third : second) as DoStubTarget;

    const options = (isClassForm ? fourth : third) as
        | DurableObjectNamespaceGetDurableObjectOptions
        | undefined;

    let id: DurableObjectId;

    if (typeof target === "string") {
        id = namespace.idFromName(target);
    } else if ("newUniqueId" in target) {
        if (namespace.newUniqueId === undefined) {
            throw new Error(
                "cffn: this namespace does not implement newUniqueId()."
            );
        }

        id = namespace.newUniqueId(target.newUniqueId);
    } else if ("idFromString" in target) {
        if (namespace.idFromString === undefined) {
            throw new Error(
                "cffn: this namespace does not implement idFromString()."
            );
        }

        id = namespace.idFromString(target.idFromString);
    } else {
        id = target;
    }

    const stub = namespace.get(id, options);

    return stub as DoStub<unknown>;
};

/**
 * Returns a strongly typed stub for a Durable Object.
 *
 * A string target is treated as a name and resolved with `idFromName`.
 * Pass a `DurableObjectId` to target an existing ID directly, or an object
 * with `newUniqueId` / `idFromString` to allocate or parse one.
 *
 * ```ts
 * const counter = getDoStub(Counter, env.COUNTER, "global");
 * const value = await counter.increment(1);
 * ```
 */
export const getDoStub = getDoStubImpl as unknown as GetDoStub;
