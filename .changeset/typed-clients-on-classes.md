---
"@cffn/cffn": minor
---

Move the typed client helpers onto the compiled classes.

- `Counter.stub(namespace, target, options?)` replaces `getDoStub(Counter, namespace, target, options?)` and types the RPC surface from the class, whatever the binding is.
- `getDoStub(namespace, target, options?)` stays for namespaces already typed as `DurableObjectNamespace<Instance>`; the class-first overload is gone.
- `OrderWorkflow.client(binding)` replaces `getWorkflowStub(OrderWorkflow, binding)`. The binding-only `getWorkflowStub(binding)` form is removed: use the binding directly when `status().output` typing is not needed.
- `WorkflowStub*` types are renamed to `WorkflowClient*`; `GetDoStub` and `GetWorkflowStub` are removed.
- `DurableObjectNamespaceLike` now requires `newUniqueId` and `idFromString`, so a namespace missing them fails at compile time instead of at first call.
- `DoStubSurface` derives from `DurableObjectStub<undefined>`, and `WorkflowClient` derives from `Workflow<Params>`, so new platform members are inherited instead of hand-copied.
