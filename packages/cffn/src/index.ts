/**
 * `@cffn/cffn` — a functional API over Cloudflare Durable Objects and Workflows.
 *
 * Define RPC methods, per-instance vars, lifecycle hooks, and hibernatable
 * WebSocket handlers in a plain object, then export the compiled
 * `DurableObject` subclass as a binding target.
 */

export {
    type AnyDoClass,
    type ClassEnv,
    type ClassMethods,
    type ClassVars,
    type CompiledDoDefinition,
    type DefineDurableObject,
    type DoClass,
    type DoContext,
    type DoDefinition,
    type DoInstance,
    type DoVars,
    type DoWebSocketHandlers,
    defineDurableObject,
} from "./durable-object/define.ts";

export {
    type DoHandler,
    type DoMethodEntry,
    type DoMethods,
    type DoPublicMethod,
    type DoPublicMethods,
    type DoSerializable,
} from "./durable-object/rpc.ts";

export {
    type DoStub,
    type DoStubSurface,
    type DoStubTarget,
    type DurableObjectNamespaceLike,
    type GetDoStub,
    getDoStub,
} from "./durable-object/stub.ts";

export { type HandlersDefinition, handlers } from "./handlers.ts";

export {
    type CreateTestDoCtx,
    type MockDoState,
    type TestDoCtx,
    type TestDoCtxOptions,
    type TestWebSocketHandlers,
    createMockDurableObjectState,
    createTestDoCtx,
} from "./testing/durable-object.ts";

export {
    type AnyWorkflowClass,
    type DefineWorkflow,
    type DefineWorkflowWith,
    type WorkflowClass,
    type WorkflowClassEnv,
    type WorkflowClassOutput,
    type WorkflowClassParams,
    type WorkflowContext,
    type WorkflowDefinition,
    type WorkflowInitContext,
    type WorkflowInstance,
    type WorkflowPublicStep,
    type WorkflowPublicSteps,
    type WorkflowRunContext,
    type WorkflowRunHandler,
    type WorkflowSerializable,
    type WorkflowStepArgs,
    type WorkflowStepContext,
    type WorkflowStepDefinition,
    type WorkflowStepEntry,
    type WorkflowStepHandler,
    type WorkflowStepResult,
    type WorkflowSteps,
    defineWorkflow,
} from "./workflow/define.ts";

export {
    type GetWorkflowStub,
    type WorkflowStub,
    type WorkflowStubBatchCreateResult,
    type WorkflowStubCreateBatch,
    type WorkflowStubInstance,
    type WorkflowStubStatus,
    getWorkflowStub,
} from "./workflow/stub.ts";
