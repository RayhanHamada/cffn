---
"@cffn/cffn": patch
---

Consolidate and rename the core modules. Durable Object RPC and lifecycle handlers share one registration path, workflow hooks share a single lifecycle type, and the test harness builds its handlers from one runner factory. Internal modules are now named after what they define: `durable-object`, `durable-object-rpc`, and `durable-object-stub`. Added coverage for step config omission, rollback-only steps, vars factories, the compiled definition marker, stub id allocation errors, and the mock storage. No API or behavior changes.
