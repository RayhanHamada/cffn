---
"@cffn/cffn": patch
---

Make `@cloudflare/dynamic-workflows` an optional peer dependency. Dynamic Workflow dispatcher helpers now ship on the `@cffn/cffn/dynamic-workflows` subpath, so the root entry no longer imports the package. Install `@cloudflare/dynamic-workflows` only when you use Dynamic Workflows.
