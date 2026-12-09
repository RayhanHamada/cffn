# cffn (cloudflare functional)

[![CI](https://github.com/RayhanHamada/cffn/actions/workflows/ci.yml/badge.svg)](https://github.com/RayhanHamada/cffn/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/%40cffn%2Fcffn?label=npm)](https://www.npmjs.com/package/@cffn/cffn)
[![npm downloads](https://img.shields.io/npm/dm/%40cffn%2Fcffn)](https://www.npmjs.com/package/@cffn/cffn)
[![license](https://img.shields.io/npm/l/%40cffn%2Fcffn)](https://www.npmjs.com/package/@cffn/cffn)

A small, functional API over Cloudflare Workers, Durable Objects, and Workflows, inspired by [RivetKit](https://github.com/rivet-dev/rivet/tree/main/rivetkit-typescript) — a library for stateful actors on any platform.

[Full Documentation](https://cffn.rayhanhamada.workers.dev/)

```ts
import { defineDurableObject, defineWorkflow } from "@cffn/cffn";

export const Counter = defineDurableObject({
    vars: { hits: 0 },
    methods: {
        increment(ctx, by: number) {
            ctx.vars.hits += by;

            return ctx.vars.hits;
        },
    },
});

export interface OrderParams {
    readonly orderId: string;
    readonly amount: number;
}

export const OrderWorkflow = defineWorkflow<Env, OrderParams>()({
    steps: {
        charge: (wf, amount: number) => `receipt:${amount}`,
    },
    async run(wf) {
        return { receipt: await wf.steps.charge(wf.params.amount) };
    },
});
```

Both compile to real Workers classes: `Counter` is a `DurableObject<Env>` subclass and `OrderWorkflow` is a `WorkflowEntrypoint<Env, Params>` subclass. Export them from the Worker and declare them as a Durable Object and Workflow binding.

Inside a definition, `ctx` is the current Durable Object's context (`DoContext`), not the Workers `ExecutionContext` a Worker entrypoint receives as its own `ctx`.

## Clients

```ts
import { getDoStub, getWorkflowStub, handlers } from "@cffn/cffn";

export default handlers({
    async fetch(_request, env) {
        const counter = getDoStub(Counter, env.COUNTER, "global");
        const hits = await counter.increment(1);

        const orders = getWorkflowStub(OrderWorkflow, env.ORDER_WORKFLOW);

        const instance = await orders.create({
            params: { orderId: "order-1", amount: 25 },
        });

        const { status, output } = await instance.status();

        return Response.json({ hits, status, output });
    },
});
```

`handlers` types a functional Worker definition as an `ExportedHandler`, keeping native argument positions. `getDoStub` exposes each method with the definition's `ctx` removed. `getWorkflowStub` checks `create` params and types `status().output`.

Requires compatibility date `2024-04-03` or later for RPC, and `"types": ["@cloudflare/workers-types"]` wherever `cloudflare:workers` is imported.

Full API: [`packages/cffn/README.md`](packages/cffn/README.md). Runnable Workers: [`examples/playground`](examples/playground/README.md) (plain Worker) and [`examples/playground-tstart`](examples/playground-tstart/README.md) (TanStack Start).

## Agent skills

[`skills/`](skills/README.md) ships four agent skills in the [agentskills.io](https://agentskills.io/specification) format, discoverable by the [skills.sh](https://skills.sh) CLI: `cffn-durable-objects`, `cffn-workflows`, `cffn-worker-handlers`, and `cffn-testing`.

```bash
npx skills@latest add rayhanhamada/cffn
```

## Development

```bash
vp install     # installs every workspace; Node and Bun come from the package.json pins
bun run ready  # build, check, skills, test: the same gate CI runs
```

| Command | Description |
| --- | --- |
| `bun run build` | Build every workspace package, including the Worker types `vp check` reads. |
| `bun run check` | Format, lint, and type-check. |
| `bun run check:skills` | Lint `skills/` with [`skill-check`](https://github.com/thedaviddias/skill-check) (`--strict`). |
| `bun run test` | Test every workspace. |
| `bun run dev` | Run the playground with `cf dev`. |

Package-level scripts work too, for example `vp run @cffn/cffn#test` or `vp run playground#dev`.

`apps/docs` is a Fumadocs site on TanStack Start, built and served on Cloudflare Workers by the Cloudflare Vite plugin. Run it with `vp run docs#dev` (port 3000) and deploy with `vp run docs#deploy`.

## CI

`.github/workflows/ci.yml` runs build → check → test on `main` pushes, every pull request, and manual dispatch, with `voidzero-dev/setup-vp` installing Vite+ and Node.js 24. The steps pass `--no-cache`: a cached rebuild can skip `cffn/dist` and `.cloudflare/types`, which the next step reads.

`.github/workflows/release.yml` deploys `apps/docs` to production only when that run publishes a new `@cffn/cffn` version, i.e. when the **Version Packages** PR merges (manual dispatches on `main` also deploy). `apps/docs` and `skills/` edits therefore go live with the next release rather than on their own. `.github/workflows/docs-preview.yml` deploys a Cloudflare preview for every other branch. Both skip the deploy when the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets are not set.

## Releasing

Publishing uses [Changesets](https://changesets.dev). `packages/cffn` publishes as `@cffn/cffn`; `apps/*` and `examples/*` are private and are never versioned.

1. `vp exec changeset` in the branch that changes `@cffn/cffn`, and commit the generated `.changeset/*.md` file.
2. On `main`, `.github/workflows/release.yml` opens or updates a **Version Packages** PR with the bump and `CHANGELOG.md` entry.
3. Merge that PR to release: the action publishes any version missing from the registry, pushes the `@cffn/cffn@x.y.z` tag, and creates the GitHub release.

Publishing authenticates in one of two ways:

- **Trusted publishing (recommended).** On npmjs.com → `@cffn/cffn` → Settings → Trusted publishing, add a GitHub Actions publisher for repository `RayhanHamada/cffn`, workflow `release.yml`, with **`npm publish` allowed** (not just stage). No secret is needed: npm exchanges the workflow's OIDC token for a short-lived credential and attaches provenance automatically. Trust can only be registered once the package exists, so the first version needs a one-off interactive publish:

    ```bash
    cd packages/cffn
    NPM_CONFIG_FORCE=true npm publish --access public --tag latest
    ```

    `NPM_CONFIG_FORCE` is required for the reason described at the end of this section. `bun publish --access public --tag latest` also works and needs no override, but it does not build `dist` first, so run `vp run @cffn/cffn#build` beforehand. Answer the 2FA prompt npm prints (or run `npm login` first).
- **`NPM_TOKEN`.** The token must be a granular access token created with **Bypass 2FA** enabled; any other token is rejected with `EOTP`/`E401`, and GitHub Actions cannot answer a one-time password. This path is deprecated: npm removes direct publishing with bypass-2FA tokens in January 2027.

The npm scope `@cffn` must exist as an npm organization (or user) that owns the package before the first publish. Create it once on npmjs.com under the publishing account, then `npm publish` from `packages/cffn` resolves `@cffn/cffn` inside it.

When neither is configured, the workflow still opens Version Packages PRs, and merging one neither publishes nor fails — the release resumes once authentication is available.

`NPM_CONFIG_FORCE` is set on the release step: `changeset publish` shells out to `npm`, and the root `devEngines.packageManager` pins Bun, which npm refuses to satisfy (`EBADDEVENGINES`). Changesets still checks the registry first, so already-published versions are never republished.
