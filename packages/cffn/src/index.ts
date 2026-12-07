/**
 * `cffn` — a functional API over Cloudflare Durable Objects.
 *
 * Define RPC methods, per-instance memory, lifecycle hooks, and hibernatable
 * WebSocket handlers in a plain object, then export the compiled
 * `DurableObject` subclass as a binding target.
 */

export {
    type AnyDoClass,
    type ClassEnv,
    type ClassMemory,
    type ClassMethods,
    type CompiledDoDefinition,
    type DefineBuilder,
    type DefineDurableObject,
    type DoClass,
    type DoContext,
    type DoDefinition,
    type DoInstance,
    type DoMemory,
    type DoWebSocketHandlers,
    defineDurableObject,
} from "./define.ts";

export {
    type BoundRpc,
    type DoHandler,
    type DoMethodEntry,
    type DoMethods,
    type DoPublicMethod,
    type DoPublicMethods,
    type DoSerializable,
    type RpcDefinition,
    type RpcInput,
    type RpcMiddleware,
    type RpcOptions,
    type RpcSchema,
    rpc,
    withMiddleware,
    withSchema,
} from "./rpc.ts";

export {
    type DoStub,
    type DoStubSurface,
    type DoStubTarget,
    type DurableObjectNamespaceLike,
    type GetDoStub,
    getDoStub,
} from "./stub.ts";

export {
    type CreateTestDoCtx,
    type MockDoState,
    type TestDoCtx,
    type TestDoCtxOptions,
    type TestWebSocketHandlers,
    createMockDurableObjectState,
    createTestDoCtx,
} from "./test-utils.ts";
