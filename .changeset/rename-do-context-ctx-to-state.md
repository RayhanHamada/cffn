---
"@cffn/cffn": minor
---

Breaking change: rename the `DoContext` property that exposes Cloudflare's `DurableObjectState` from `ctx.ctx` to `ctx.state`. Update handlers that reach the raw state, for example `ctx.ctx.acceptWebSocket(server)` becomes `ctx.state.acceptWebSocket(server)`. The `ctx.storage`, `ctx.env`, `ctx.id`, and `ctx.vars` properties are unchanged.
