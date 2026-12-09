# Dynamic Workflows research

Research target: how `@cffn/cffn` should expose Cloudflare **Dynamic Workflows** as a functional API.
Read on **2026-12-09** from the docs and the published `@cloudflare/dynamic-workflows@0.1.1`.

## Sources

- Model and guide: <https://developers.cloudflare.com/dynamic-workers/usage/dynamic-workflows/>
- Announcement: <https://blog.cloudflare.com/dynamic-workflows>
- Library README: <https://github.com/cloudflare/dynamic-workflows>
- Package: <https://registry.npmjs.org/@cloudflare/dynamic-workflows/latest> (0.1.1, MIT, no runtime dependencies)
- Local source of truth: `node_modules/@cloudflare/dynamic-workflows/dist` after install.

## What the product does

A Workflow is normally bound to one static `class_name` at deploy time. Dynamic Workflows lets one
dispatcher Worker route each instance into tenant code loaded at run time through Worker Loader:

1. The dispatcher wraps its real `Workflow` binding with `wrapWorkflowBinding(metadata)`. Every
   `create()` through the wrapper stores `{ __dispatcherMetadata, params }` as the instance payload.
2. A single `WorkflowEntrypoint` returned by `createDynamicWorkflowEntrypoint(loadRunner)` is the
   registered `class_name`. On each `run(event, step)` it unwraps the payload, calls `loadRunner`
   with the metadata plus the dispatcher's `env`/`ctx`, and delegates to the returned runner's
   `run(innerEvent, step)`.
3. The engine keeps durability: steps, sleeps, waits, retries, and replay caching are unchanged.
4. Each replay reloads the tenant module, so the loader callback must be deterministic for a given
   metadata value.

`DynamicWorkflowBinding` is a `WorkerEntrypoint` because bindings cross the Dynamic Worker RPC
boundary. The dispatcher **must re-export it by that exact name** so `wrapWorkflowBinding` can find
it on `cloudflare:workers` `exports`.

## Constraints that shape the cffn API

- **Metadata is persisted in the instance payload.** Tenant code can read it back through
  `instance.status()`. It is routing information, not an authorization or secret channel.
- **The inner event is narrower than `WorkflowEvent`.** The library builds
  `{ payload, timestamp, instanceId }`; `workflowName`, `schedule`, and `payload`'s envelope are not
  forwarded. cffn still types the runner with the native event, so `wf.workflowName` is `undefined`
  in dynamic mode even though the type says `string`.
- **The wrapped binding forwards `create`, `createBatch`, and `get`.** `DynamicWorkflowBinding` has
  no `deleteBatch`; use the dispatcher's raw binding for deletion. Its `createBatch` implementation
  maps over an array, so the newer object form (`{ count }`) is not supported through the wrapper.
- **The official library is pre-1.0 (0.1.1).** Keep the adapter thin and pin `^0.1.1` (0.x caret).
- **TypeScript recursion in Worker projects.** Structurally typing a stub around `WorkerStub`'s
  generic `getEntrypoint` trips TS 7 circular-type checks (`MethodOrProperty`,
  `MaybeCallableProvider`) when the generated `Env` is in scope. `getDynamicWorkflowRunner` takes
  `WorkerStub` directly; a cast at the loader boundary would otherwise be required.
- **Worker Loader does no package resolution.** The `modules` map must contain every imported
  module; there is no build step and no `node_modules` lookup. Tenant code importing
  `@cffn/cffn` must be bundled first (for example with `@cloudflare/worker-bundler`, declaring
  `@cffn/cffn` in the bundler's input `package.json`). The playground tenant is deliberately
  platform-only so it can be passed as raw source.
- **Tests cannot load `cloudflare:workers` at runtime.** The package suite aliases the module to a
  shim; the dependency also needs `server.deps.inline` so Vite transforms it instead of handing it
  to Node's ESM loader.

## cffn design

cffn already has the tenant half: `defineWorkflow` compiles to a `WorkflowEntrypoint` subclass whose
functional `run(event, step)` matches the runner shape. Only the dispatcher glue is missing.

`defineDynamicWorkflow<Env, Metadata>()({ load, bindingName? })` returns:

- `entrypoint`: the compiled `WorkflowEntrypoint` class. Export it as the dispatcher's Workflow
  `class_name`;
- `bind(metadata, options?)`: a thin, typed call to `wrapWorkflowBinding`, so the loader can hand a
  metadata-tagged binding to the Dynamic Worker's `env`.

`getDynamicWorkflowRunner(stub, exportName, options?)` removes the usual
`getEntrypoint(...) as unknown as WorkflowRunner` cast at the Worker Loader boundary.

`DynamicWorkflowBinding` and `MissingDispatcherMetadataError` are re-exported from
`@cffn/cffn/dynamic-workflows`, so a dispatcher depends on `@cffn/cffn` plus the optional
`@cloudflare/dynamic-workflows` peer.

The dispatcher compiles through the official `createDynamicWorkflowEntrypoint` rather than copying
its unwrap logic. The internal envelope format is explicitly not public; reimplementing it would
couple cffn to an unstable detail for no gain. The consequence is the known `workflowName` gap above.

## Rejected alternatives

- **Reimplement the binding and entrypoint in cffn.** Duplicates `InstanceStub` RPC wrapping and the
  envelope contract, and loses upstream fixes.
- **Make `defineDynamicWorkflow` return only the class, with `bind` as a static.** Less discoverable
  in types and docs; the dispatcher is two artifacts, so an explicit object is clearer.
- **Infer `Params`/`Output` from `load`.** The runner event is contravariant, and TypeScript cannot
  reliably infer through the loader's return annotation. `bind<Params>()` and
  `getDynamicWorkflowRunner<Params, Output>()` type at the call sites that matter.
