# cffn docs

Fumadocs on TanStack Start, deployed to Cloudflare Workers with the
[Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/).

```bash
vp run dev      # cf dev
vp run build    # cf build
vp run deploy   # cf deploy
```

Content lives in `content/docs`. The Worker name and compatibility date are in
`cloudflare.config.ts`; the plugin generates `Env` in `.cloudflare/types` from
it (`vp run typecheck` refreshes them).
