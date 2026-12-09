---
"@cffn/cffn": minor
---

Add a functional API for Cloudflare Dynamic Workflows. `defineDynamicWorkflow` compiles a tenant loader into a dispatcher `WorkflowEntrypoint` and exposes `bind(metadata)` for metadata-tagged Workflow bindings, `getDynamicWorkflowRunner` types Worker Loader entrypoints, and `DynamicWorkflowBinding` plus `MissingDispatcherMetadataError` are re-exported so dispatchers only depend on `@cffn/cffn`.
