# cffn docs

Fumadocs on TanStack Start, deployed to Cloudflare Workers with the
[Cloudflare Vite plugin](https://developers.cloudflare.com/workers/vite-plugin/).

```bash
bun run dev      # cf dev
bun run build    # cf build
bun run deploy   # cf deploy
```

Content lives in `content/docs`. The Worker name and compatibility date are in
`cloudflare.config.ts`; the plugin generates `Env` in `.cloudflare/types` from
it (`bun run typecheck` refreshes them).
