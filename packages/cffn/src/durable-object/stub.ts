import type { DO_METHODS, DoPublicMethods } from "./rpc.ts";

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
 * RPC methods have `ctx` removed and always return a `Promise` of the
 * handler's awaited result. Reserved Durable Object lifecycle methods are not
 * exposed.
 */
export type DoStubSurface<Methods> = DurableObjectStub &
    DoPublicMethods<Methods>;

/** Resolves the RPC-side stub surface for a compiled instance type. */
export type DoStub<Instance> = Instance extends {
    readonly [DO_METHODS]: infer Methods;
}
    ? DoStubSurface<Methods>
    : Instance extends Rpc.DurableObjectBranded
      ? DurableObjectStub<Instance>
      : DurableObjectStub;

/**
 * The subset of `DurableObjectNamespace` used by the client helpers.
 *
 * This accepts both strongly-typed and `cf workers types`-generated (untyped)
 * namespaces.
 */
export interface DurableObjectNamespaceLike {
    readonly idFromName: (name: string) => DurableObjectId;
    readonly newUniqueId: (
        options?: DurableObjectNamespaceNewUniqueIdOptions
    ) => DurableObjectId;
    readonly idFromString: (id: string) => DurableObjectId;
    readonly get: (
        id: DurableObjectId,
        options?: DurableObjectNamespaceGetDurableObjectOptions
    ) => unknown;
}

/**
 * Resolves a target to an ID and returns the namespace's stub for it.
 *
 * @internal
 */
export const resolveDoStub = (
    namespace: DurableObjectNamespaceLike,
    target: DoStubTarget,
    options?: DurableObjectNamespaceGetDurableObjectOptions
): unknown => {
    let id: DurableObjectId;

    if (typeof target === "string") {
        id = namespace.idFromName(target);
    } else if ("newUniqueId" in target) {
        id = namespace.newUniqueId(target.newUniqueId);
    } else if ("idFromString" in target) {
        id = namespace.idFromString(target.idFromString);
    } else {
        id = target;
    }

    return namespace.get(id, options);
};

/**
 * Returns a strongly typed stub from a namespace whose instance type is known.
 *
 * For an untyped binding, use the compiled class instead:
 *
 * ```ts
 * const counter = Counter.stub(env.COUNTER, "global");
 * ```
 *
 * A string target is treated as a name and resolved with `idFromName`.
 * Pass a `DurableObjectId` to target an existing ID directly, or an object
 * with `newUniqueId` / `idFromString` to allocate or parse one.
 *
 * ```ts
 * getDoStub(exports.Counter, "global");
 * ```
 */
export const getDoStub = <Instance extends Rpc.DurableObjectBranded>(
    namespace: DurableObjectNamespace<Instance>,
    target: DoStubTarget,
    options?: DurableObjectNamespaceGetDurableObjectOptions
): DoStub<Instance> =>
    resolveDoStub(namespace, target, options) as DoStub<Instance>;
