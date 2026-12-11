---
"@cffn/cffn": minor
---

Rename `DoContext.ctx` to `DoContext.state`. Handlers now reach the raw `DurableObjectState` as `ctx.state`; update any `ctx.ctx` access (for example `ctx.ctx.acceptWebSocket(...)` becomes `ctx.state.acceptWebSocket(...)`).
