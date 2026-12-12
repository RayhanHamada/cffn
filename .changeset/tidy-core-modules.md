---
"@cffn/cffn": patch
---

Consolidate and regroup the core modules. Durable Object RPC and lifecycle handlers share one registration path, workflow hooks share a single lifecycle type, and the test harness builds its handlers from one runner factory. Source modules now live in domain folders: `durable-object/` (`define`, `rpc`, `stub`), `workflow/` (`define`, `stub`), `dynamic-workflow/`, and `testing/`. Added coverage for step config omission, rollback-only steps, vars factories, the compiled definition marker, stub id allocation errors, and the mock storage. No API or behavior changes.
