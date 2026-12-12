---
"@cffn/cffn": patch
---

Consolidate the core modules. Durable Object RPC and lifecycle handlers now share one registration path, workflow hooks share a single lifecycle type, and the test harness builds its handlers from one runner factory. No API or behavior changes.
