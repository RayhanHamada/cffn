---
"@cffn/cffn": patch
---

Consolidate the core modules. Durable Object RPC and lifecycle handlers share one registration path, workflow hooks share a single lifecycle type, and the test harness builds its handlers from one runner factory. Source modules now lead with their public types, keep internals together below, and close with the factory. No API or behavior changes.
