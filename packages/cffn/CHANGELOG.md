# @cffn/cffn

## 0.2.2

### Patch Changes

- [#24](https://github.com/RayhanHamada/cffn/pull/24) [`cc04fc6`](https://github.com/RayhanHamada/cffn/commit/cc04fc64b257d998e49b34b8557bcaae7cc6c0ef) Thanks [@RayhanHamada](https://github.com/RayhanHamada)! - Make `@cloudflare/dynamic-workflows` an optional peer dependency. Dynamic Workflow dispatcher helpers now ship on the `@cffn/cffn/dynamic-workflows` subpath, so the root entry no longer imports the package. Install `@cloudflare/dynamic-workflows` only when you use Dynamic Workflows.

## 0.2.1

### Patch Changes

- [#22](https://github.com/RayhanHamada/cffn/pull/22) [`95c124c`](https://github.com/RayhanHamada/cffn/commit/95c124ceffb06d03ca654ec3f0068c2f511d29ec) Thanks [@RayhanHamada](https://github.com/RayhanHamada)! - Simplify the package README to the essentials: install, Durable Object and Workflow quick starts, testing, an API map, and links to the full documentation.

## 0.2.0

### Minor Changes

- [#18](https://github.com/RayhanHamada/cffn/pull/18) [`3d7cf17`](https://github.com/RayhanHamada/cffn/commit/3d7cf1779b5cc4e40cb73b83c1fccb43c6354ce0) Thanks [@RayhanHamada](https://github.com/RayhanHamada)! - Add a functional API for Cloudflare Dynamic Workflows. `defineDynamicWorkflow` compiles a tenant loader into a dispatcher `WorkflowEntrypoint` and exposes `bind(metadata)` for metadata-tagged Workflow bindings, `getDynamicWorkflowRunner` types Worker Loader entrypoints, and `DynamicWorkflowBinding` plus `MissingDispatcherMetadataError` are re-exported so dispatchers only depend on `@cffn/cffn`.

## 0.1.0

### Minor Changes

- [#9](https://github.com/RayhanHamada/cffn/pull/9) [`fd15396`](https://github.com/RayhanHamada/cffn/commit/fd1539662b1f46832c77a207b2731b7e9a46967f) Thanks [@RayhanHamada](https://github.com/RayhanHamada)! - initial release
