# Changesets + `changesets/action`: research for publishing `@cffn/cffn`

Research target: how to publish `packages/cffn` (npm name `@cffn/cffn`) from a Bun-workspaces
monorepo with `changesets/action`, and what to configure in this repo
(`RayhanHamada/cffn`, default branch `main`, Node 24 in CI, Bun 1.4.5, `voidzero-dev/setup-vp`).

All version numbers below were read from the npm registry and the GitHub API on **2026-12-08**.

> Note on the docs domain: `docs.changesets.com` **does not resolve** (`getaddrinfo ENOTFOUND`). The
> current documentation site is **<https://changesets.dev>** — confirmed by the `homepage` field of
> `@changesets/cli@3.1.0` (`https://changesets.dev`) and by the v3 announcement post
> (<https://github.com/changesets/changesets/blob/main/docs/blog/announcing-changesets-v3.md>:
> "You are currently reading this post on our new website: https://changesets.dev!").
> Doc pages are therefore cited as `changesets.dev/guide/...`, backed by the Markdown sources in
> `changesets/changesets` → `docs/guide/*.md`.

---

## TL;DR of the non-obvious findings

1. **`@changesets/action@v1` is no longer the current major.** The latest release is **v2.1.2**
   (published 2026-09-07). v2 requires **Changesets CLI v3** and hard-fails on CLI v2.
2. **v1 and CLI v3 silently break release detection.** v1 detects published packages by regexing
   `New tag:` out of the publish stdout. That string **exists in CLI 2.29.7 but was removed in CLI
   3.1.0** (verified by grepping both published tarballs). Under v1 + CLI 3, `npm publish` succeeds
   but the action reports `published: false` and creates **no GitHub releases or tags**.
3. **v2 removed the `.npmrc`/`NPM_TOKEN` magic.** v1 wrote `//registry.npmjs.org/:_authToken=$NPM_TOKEN`
   into `~/.npmrc` for you. v2 does **not** — you must set up npm auth yourself.
4. **`changeset publish` never uses `bun publish`.** It shells out to **`npm publish`** for every
   package manager except pnpm/yarn.
5. **Bun workspaces *are* supported**, but only when the root `package.json` has `workspaces` **and**
   a `bun.lock`/`bun.lockb` lockfile sits next to it (`@manypkg/tools` `BunTool`).
6. **This repo's root `devEngines.packageManager: bun` makes every `npm` command fail with
   `EBADDEVENGINES`** — and `changeset publish` spawns `npm info`/`npm publish`. The shipped workflow
   scopes `NPM_CONFIG_FORCE=true` to the release step to get past it. See pitfall 15.

---

## 1. Current versions and Bun-workspace support

### Registry facts

| Package | Latest | `engines` |
| --- | --- | --- |
| `@changesets/cli` | **3.1.0** | `npm >=10.9.0`, `node ^22.11 \|\| ^24 \|\| >=26`, `pnpm >=10.0.0`, `yarn >=4.5.2` |
| `@changesets/changelog-github` | **2.0.1** | `node ^22.11 \|\| ^24 \|\| >=26` |

Sources: <https://registry.npmjs.org/@changesets/cli/latest>,
<https://registry.npmjs.org/@changesets/changelog-github/latest>.

So the current stable **majors** are `@changesets/cli@3` and `@changesets/changelog-github@2`.
(CLI v3.0.0 shipped 2026-08-11 per the announcement post; 3.1.0 is the current patch line.)

Both packages are **ESM-only** — CLI 3.1.0 has `"type": "module"` and an `exports` map ending in
`./dist/index.mjs`. The migration guide states: *"`@changesets/cli` and the other Changesets packages
are now published as ES modules."*
(<https://github.com/changesets/changesets/blob/main/docs/guide/migration.md>)

### Does Changesets read `bun.lock` / Bun workspaces?

**Yes — via `@manypkg/tools`' `BunTool`.** The workspace-detection chain is
`@changesets/cli` → `@manypkg/get-packages@^3.1.0` → `@manypkg/tools@^2`.

`@manypkg/tools` ships `src/BunTool.ts`, whose root check is:

```ts
async isMonorepoRoot(directory: string): Promise<boolean> {
  const [pkgJson, hasLockFile] = await Promise.all([
    readJson(directory, "package.json") as Promise<BunPackageJSON>,
    hasBunLockFile(directory),
  ]);
  if (pkgJson.workspaces && hasLockFile) { ... return true; }
```

and

```ts
async function hasBunLockFile(directory: string): Promise<boolean> {
  await Promise.any([
    fsp.access(path.join(directory, "bun.lockb"), F_OK),
    fsp.access(path.join(directory, "bun.lock"), F_OK),
  ]);
```

It accepts both `workspaces: string[]` and `workspaces: { packages: string[]; catalog?: ... }`.
Source: <https://github.com/changesets/manypkg/blob/main/packages/tools/src/BunTool.ts>.
This repo satisfies both conditions (`"workspaces": ["packages/*", "apps/*", "tools/*", "examples/*"]`
+ committed `bun.lock`), so `getPackages()` resolves `tool.type === "bun"` and enumerates all workspaces.

Caveats worth knowing:

- The **documentation** only lists pnpm/npm/yarn as supported package managers
  (<https://changesets.dev/guide/getting-started>: *"Changesets requires Node.js `^22.11 || ^24 || >=26`
  and supports these package managers: pnpm, npm, yarn"*). Bun works only because `@manypkg` detects it;
  it is not a documented, tested target. Budget for the possibility of edge cases.
- **Publishing always goes through npm.** `getPublishTool()` maps anything that is not pnpm or yarn to
  npm:
  ```ts
  if (!["pnpm", "yarn"].includes(packageManager)) {
    packageManager = "npm";
  }
  ```
  (<https://github.com/changesets/changesets/blob/main/packages/cli/src/commands/publish/getPublishTool.ts>)
  `npmPublish` then runs `npm publish --json --access <access> --tag <tag>` from the package directory
  (<https://github.com/changesets/changesets/blob/main/packages/cli/src/lib/npm.ts>). Consequence:
  the publish job needs a working, authenticated **npm** (provided by the Node install in CI), and
  `bun publish` is never invoked.
- Tag format: `buildGitTag()` yields `` `${name}@${version}` `` for any non-`root` tool, so Bun
  workspaces get `@cffn/cffn@0.1.0`, not `v0.1.0`
  (<https://github.com/changesets/changesets/blob/main/packages/cli/src/utils/gitTags.ts>).

---

## 2. `.changeset/config.json` schema

The authoritative machine-readable schema ships with `@changesets/config@4.1.0` as `schema.json`
(<https://unpkg.com/@changesets/config@4.1.0/schema.json>). It is the `$schema` value that
`changeset init` writes. Prose documentation: <https://changesets.dev/guide/config>.

Unknown top-level keys are tolerated but dropped: the config is parsed with valibot's
`object({...})` (`WrittenConfigSchema`) and the shipped defaults themselves include `$schema`, which is
*not* in the validation object
(<https://github.com/changesets/changesets/blob/main/packages/config/src/index.ts>). `[INFERENCE]`
based on valibot's non-strict `object()` semantics — keep `$schema` only as the first key and expect
it to be ignored.

### Fields that matter

| Field | Type | Default | Why it matters here |
| --- | --- | --- | --- |
| `changelog` | `false \| string \| [string, opts]` | `"@changesets/cli/changelog"` | Which changelog generator runs. `@changesets/changelog-github` gives PR/commit/author links but **requires `GITHUB_TOKEN`**. |
| `commit` | `boolean \| string \| [string, opts]` | `false` | Auto-commits from `changeset add`/`version`. **Leave `false` with the action** — the action makes its own `Version Packages` commit. `true` implies `["@changesets/cli/commit", {"skipCI": "version"}]`, which injects `[skip ci]`. |
| `fixed` | `string[][]` | `[]` | Lockstep versioning groups. Not wanted for one public package. |
| `linked` | `string[][]` | `[]` | Shared-version groups without forcing bumps. Not wanted. |
| `access` | `"restricted" \| "public"` | `"restricted"` | Changesets' docs: with `restricted`, packages "will be published as private, requiring log in to an npm account with access to install"; they also say *"For most cases you will want to set this to `public`"*. The package is public, so use `public`. |
| `baseBranch` | `string` | `"main"` | Used for `--since` comparisons and the version branch base. `main` here. |
| `updateInternalDependencies` | `"patch" \| "minor"` | `"patch"` | Whether workspace-internal ranges get rewritten on patch bumps. |
| `ignore` | `string[]` | `[]` | **Temporary** release skips. Do **not** use it for the private apps/examples. |
| `privatePackages` | `{version, tag} \| boolean` | `{version:false, tag:false}` | v3 changed this: private packages are no longer versioned or tagged by default. |
| `bumpVersionsWithWorkspaceProtocolOnly` | `boolean` | `false` | Restricts range rewriting to `workspace:` ranges. |
| `changedFilePatterns` | `string[]` | `["**"]` | Which files count as a change for `changeset status --since`. |
| `format` | `"auto" \| "prettier" \| "oxfmt" \| "deno" \| "biome" \| "dprint" \| false` | `"auto"` | `auto` auto-detects an installed formatter. |
| `snapshot` | `{useCalculatedVersion?, prereleaseTemplate?}` | `{}` | Only used by `version --snapshot`. |
| `stagedPublishing` | `boolean` | `false` | npm staged publishing. **Not supported with Changesets yet** ("At the moment, Staged Publishing does not work with Changesets"). |
| `___experimentalUnsafeOptions_WILL_CHANGE_IN_PATCH` | object | `{}` | `updateInternalDependents`, `onlyUpdatePeerDependentsWhenOutOfRange`. |

### Why private packages need no `ignore` entries

`shouldSkipPackage()` skips a package when it is in `ignore`, **or** when it is `private` and private
packages are not allowed, **or** when it has no `version` field:

```ts
export function shouldSkipPackage({ packageJson }, { ignore, allowPrivatePackages }) {
  if (ignore.includes(packageJson.name)) return true;
  if (packageJson.private && !allowPrivatePackages) return true;
  return !packageJson.version;
}
```

(<https://github.com/changesets/changesets/blob/main/packages/should-skip-package/src/index.ts>)

`apps/docs` and `examples/playground` are both `"private": true` **and** have no `version` field, so
they are skipped twice over. The migration guide explicitly tells v2 users to *remove* such packages
from `ignore`.

`ignore` also has sharp edges (documented at <https://changesets.dev/guide/config#ignore>):

- a changeset naming an ignored package *and* a released one makes `publish` **fail**;
- a released package depending on an ignored one also fails;
- the config validator enforces this up-front (`alsoSkipDependentsOfSkipped`): *"Invalid tree: "X"
  depends on the skipped package "Y", but "X" is not skipped."*

And `privatePackages.tag: true` with `version: false` is a hard validation error
(`noPrivateTagWithoutPrivateVersion`).

### Minimal correct config for this repo

```json
{
    "$schema": "https://unpkg.com/@changesets/config@4.1.0/schema.json",
    "changelog": ["@changesets/changelog-github", { "repo": "RayhanHamada/cffn" }],
    "commit": false,
    "access": "public",
    "baseBranch": "main",
    "fixed": [],
    "linked": [],
    "ignore": [],
    "updateInternalDependencies": "patch",
    "bumpVersionsWithWorkspaceProtocolOnly": true,
    "privatePackages": { "version": false, "tag": false }
}
```

Every other field is left at its default. Notes:

- `$schema` is pinned to the installed `@changesets/config` major (4.x ships with CLI 3) so editors
  validate correctly.
- `commit: false` is deliberate — the action owns the release commit.
- `access: "public"` is technically redundant with `packages/cffn/package.json`'s
  `"publishConfig": { "access": "public" }` (which overrides the config, per
  <https://changesets.dev/guide/config#access>), but it makes the intent explicit and protects any
  future unscoped package.
- `bumpVersionsWithWorkspaceProtocolOnly: true` matters because `examples/playground` declares
  `"@cffn/cffn": "workspace:*"`; it keeps range rewrites scoped to workspace-protocol deps.
- If you prefer a changelog that works **without** a GitHub token (see §5), swap the first entry for
  `"@changesets/cli/changelog"` and drop the `@changesets/changelog-github` dependency.

---

## 3. `changesets/action`: inputs, permissions, flow, detection

### Which major to use

| | v1 | v2 |
| --- | --- | --- |
| Latest | **1.9.0** | **2.1.2** (2026-09-07) |
| Where | `v1` / `maintenance/v1` branches | `main` / `v2` branches |
| Changesets CLI | CLI v2 (`bump`/`version`) | **CLI v3 only**; throws on CLI v2 |
| npm auth | writes `~/.npmrc` from `NPM_TOKEN` | **none** — bring your own |
| Published detection | regex `New tag:` on stdout | `CHANGESETS_OUTPUT` NDJSON file |

Evidence:

- v2 `README.md`: *"This is the development branch for `changesets/action` v2 compatible with
  Changesets v3. For the v1 code compatible with Changesets v2, check out the
  [`maintenance/v1`](https://github.com/changesets/action/tree/maintenance/v1) branch."*
  (<https://github.com/changesets/action/blob/main/README.md>)
- v2 `validateChangesetsCliVersion()`:
  *"This version of the Changesets action is designed to work with Changesets CLI v3. Changesets CLI v2
  is not supported; use Changesets action v1 instead, which is compatible with CLI v2."*
  (<https://github.com/changesets/action/blob/main/src/utils.ts>)
- v2 CHANGELOG 2.0.0: *"Removed `.npmrc` handling when the `NPM_TOKEN` environment variable is set.
  Authentication should be handled via Trusted Publishing instead."* (PR #695)
  (<https://github.com/changesets/action/blob/main/CHANGELOG.md>)
- Release list: <https://api.github.com/repos/changesets/action/releases> — newest is `v2.1.2`.
- `@v1` / `@v2` are **branch** refs, not moving tags: `git/ref/heads/v1` and `git/ref/heads/v2`
  exist, while `git/ref/tags/v1` and `git/ref/tags/v2` return 404. `heads/v1` resolves to
  `a45c4d5`, which is exactly the commit behind `v1.9.0`. Because a branch ref is mutable, pin a
  commit SHA if you need an immutable release pipeline.

**Decision: use v2.** v1 is maintenance-only, and v1 cannot be paired with CLI 3 without losing
release/tag creation (§5, pitfall 1).

### v2 inputs (exact names)

From <https://github.com/changesets/action/blob/main/action.yml>:

| Input | Default | Notes |
| --- | --- | --- |
| `github-token` | `${{ github.token }}` | **The only way to pass a token in v2.** |
| `publish-script` | — | Command that builds + publishes. Omit to disable publishing entirely. |
| `version-script` | — | Defaults to running the CLI's `version` command directly. |
| `commit-message` | `Version Packages` | |
| `pr-title` | `Version Packages` | |
| `pr-draft` | — | `create` or `always`. |
| `pr-base-branch` | `github.ref_name` | |
| `create-github-releases` | `true` | |
| `push-git-tags` | `true` | Forced `true` when `create-github-releases` is `true`. Setting `create-github-releases: true` **with** `push-git-tags: false` throws. |
| `push-with-git-cli` | `false` | API pushes are GPG-signed; Git CLI pushes use the token in extra headers. |
| `cwd` | repo root | Re-added in 2.1.0. |

Outputs: `published`, `published-packages`, `has-changesets`, `pr-number`.

**Do not use the v1 names.** `publish`, `version`, `commit`, `title`, `branch`, `prDraft`,
`createGithubReleases` are rejected by `throwOnRenamedInputs()` with
*"The following inputs have been renamed: ... Please update your workflow file."*
(<https://github.com/changesets/action/blob/main/src/index.ts>).

### Does it need `GITHUB_TOKEN` env *in addition to* `github-token`?

- **v1:** accepts either — `process.env.GITHUB_TOKEN || core.getInput("github-token")`, and it
  deliberately *prefers* the env var "to maintain compatibility with workflows created before
  github-token input was introduced" (`v1/src/index.ts`).
- **v2:** the input is the only mechanism, **and setting the env var can fail the run**:
  ```ts
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_TOKEN !== githubToken) {
    throw new Error('The GITHUB_TOKEN environment variable is set and does not match the "github-token" input. ...');
  }
  ```
  So in v2: **do not set `GITHUB_TOKEN` in `env:`** — rely on the `github-token` default, or pass a
  PAT/GitHub-App token explicitly via `with: github-token:`.

### Required permissions and repo setting

v2 README "Requirements":

- `contents: write` — to commit version changes and push tags
- `pull-requests: write` — to create/update the version PR
- `id-token: write` — **only** if using trusted publishing

Plus a repository toggle that is easy to miss (docs prerequisite):
*"in your repository settings, in `Actions > General`, the `Allow GitHub Actions to create and approve
pull requests` option is enabled"* — otherwise you get
`GitHub Actions is not permitted to create or approve pull requests`.
(<https://changesets.dev/guide/automating#prerequisites>)

The docs also recommend scoping `id-token: write` **only** onto the publishing job, and resetting
permissions at workflow level (`permissions: {}`).

### How the version-PR flow works

`readChangesetState()` returns `{ preState, changesets }` from `@changesets/read` / `@changesets/pre`
(<https://github.com/changesets/action/blob/main/src/readChangesetState.ts>). `main()` then switches
on four mutually exclusive cases:

```ts
case !hasChangesets && !hasPublishScript:   // log + return (no-op)
case !hasChangesets && hasPublishScript:    // runPublish(...)
case hasChangesets && !hasNonEmptyChangesets: // "All changesets are empty. Not creating PR"
case hasChangesets:                         // runVersion(...)
```

`runVersion()` creates/updates branch `changeset-release/<base>`, runs the version command, commits,
pushes, then looks for an open PR from that branch into `base` and **creates** it if absent or
**updates title + body** if present (GraphQL `updatePullRequest`, optionally converting back to draft).
PR body is capped at 60 000 chars, degrading first to headers-only and then to a single notice.

### How it detects "published" vs "no changesets" — cite this

This is the mechanism you must not get wrong:

1. The action spawns the publish command with `CHANGESETS_OUTPUT=<temp>/changesets-output-<uuid>.ndjson`
   in the environment (`runPublish()` in `src/run.ts`).
2. CLI v3's CLI parser maps that env var onto the `--output` flag:
   ```ts
   function withEnvOptions(options) {
     if (options.output == null && process.env.CHANGESETS_OUTPUT) {
       options.output = process.env.CHANGESETS_OUTPUT;
     }
   }
   ```
   (<https://github.com/changesets/changesets/blob/main/packages/cli/src/cli.ts>)
3. Whenever the CLI creates a tag it appends one NDJSON line
   `{"type":"git-tag","tag":"@cffn/cffn@0.1.0","packageName":"@cffn/cffn"}`
   (`createGitTags()` → `opts.reporter?.write({...})` in
   `packages/cli/src/commands/git-tag/utils.ts`; writer in `packages/cli/src/utils/output.ts`).
4. The action parses those lines; **`published` is `true` iff at least one `git-tag` event was
   emitted**:
   ```ts
   if (releases.length) {
     return { published: true, publishedPackages: ..., exitCode };
   }
   return { published: false, exitCode: changesetPublishOutput.exitCode };
   ```
5. Baselines are set before the switch: `core.setOutput("published", "false")`,
   `published-packages = "[]"`, `has-changesets = String(hasChangesets)`.

The v2 changelog records exactly this change: *"Published packages detection done through stdout
parsing was replaced with one based on the shared output file using `CHANGESETS_OUTPUT` environment
variable. When using custom scripts this environment variable should always be passed down to the
Changesets CLI invocations."* (2.0.0, PR #678)

Practical consequences:

- A **custom `publish-script`** that does not forward `CHANGESETS_OUTPUT` still publishes, but the
  action warns and cannot create releases/tags (2.0.0 patch, PR #697).
- If the CLI is too old to emit NDJSON (i.e. CLI v2 under action v2), nothing matches — but v2 blocks
  that combination up front anyway.

### Does the action skip publishing when there are no changesets?

It depends on whether `publish-script` is set:

- **No `publish-script`** → with no changesets it logs
  *"No changesets present or were removed by merging version PR. Not publishing because
  publish-script is not set."* and returns. Nothing is published, ever.
- **With `publish-script`** (or the `/publish` sub-action, which always publishes) → with no
  changesets it logs *"No changesets found. Attempting to publish any unpublished packages to npm"*
  and runs the publish command on **every** matching push. That is what makes "merge the version PR →
  publish" work: merging removes the changeset files, which flips the branch into publish mode.
  When nothing is unpublished the CLI logs `No unpublished projects to publish.` and exits 0.

---

## 4. npm auth, provenance, and trusted publishing

### Does `changeset publish` use `.npmrc` `_authToken`?

**Yes — indirectly, because it shells out to `npm publish`.** `@changesets/cli` never reads npm
credentials itself; it executes `npm publish` with `cwd: pkg.dir`, and npm resolves config from
`NPM_CONFIG_USERCONFIG`, the project `.npmrc`, and `~/.npmrc`.
(<https://github.com/changesets/changesets/blob/main/packages/cli/src/lib/npm.ts> — note the comment
*"cwd is super important for correct resolution of `.npmrc`"*.)

So this file, from the **v1** action README, is exactly the shape npm wants:

```ini
//registry.npmjs.org/:_authToken=${NPM_TOKEN}
```

v1 generated it automatically. **v2 does not** — the v2 `src/` tree contains no `npmrc`, `NPM_TOKEN`,
or `ACTIONS_ID_TOKEN` handling at all (grep over `src/` at tag `v2.1.2` returns nothing). The v2
changelog says to use trusted publishing, or *"If a token is still needed, use `actions/setup-node` to
set it up instead via the `registry-url` option."*

npm's `.npmrc` semantics support the `${VAR}` form and expand it at read time:

> "Environment variables can be replaced using `${VARIABLE_NAME}`. By default if the variable is not
> defined, it is left unreplaced."
> — <https://docs.npmjs.com/cli/v11/configuring-npm/npmrc>

`setup-vp` (already used in `ci.yml`) exposes the same affordance:

> `registry-url` — "Optional registry to set up for auth. Will write .npmrc in `$RUNNER_TEMP` with
> registry and auth config, and set `NPM_CONFIG_USERCONFIG` to point npm at it. Auth token is read from
> env.`NODE_AUTH_TOKEN`."
> — <https://github.com/voidzero-dev/setup-vp/blob/v1.22.0/action.yml> (input present at that tag)

### `publishConfig.provenance` vs `NPM_CONFIG_PROVENANCE`

`publishConfig.provenance` and `NPM_CONFIG_PROVENANCE` are interchangeable ways to make npm attach a
provenance attestation (a third is `.npmrc: provenance=true`):

> "In your GitHub Actions workflow, you can use an environment variable called
> `NPM_CONFIG_PROVENANCE`, and set it to `true`. ... You can add a `publishConfig` block to your
> `package.json` ... `"publishConfig": { "provenance": true }`"
> — <https://docs.npmjs.com/generating-provenance-statements>

`@changesets/cli` does not pass `--provenance`; it relies on npm reading this config, so use one of the
two config forms, not a CLI flag.

Provenance requirements (same page):

- `permissions: id-token: write` — *"The critical requirement is the `id-token: write` permission,
  which allows GitHub Actions to generate OIDC tokens."*
- a **GitHub-hosted** runner, a supported CI/CD provider, and (for the automatic path) a public
  repository and public package. Provenance from private repos is explicitly unsupported.
- npm CLI `>= 9.5.0`.

`id-token: write` lets the job mint a GitHub OIDC token; npm exchanges it for a Sigstore signing
certificate (or, with trusted publishing, for a short-lived registry credential).

### Automatic provenance with Trusted Publishing

> "When you publish using trusted publishing from GitHub Actions or GitLab CI/CD, npm automatically
> generates and publishes provenance attestations for your package. This happens by default—you don't
> need to add the `--provenance` flag."
> — <https://docs.npmjs.com/trusted-publishers>

Trusted publishing additionally removes the token entirely: it *"eliminates the need for long-lived npm
tokens"*, requires npm CLI `>= 11.5.1` and Node `>= 22.14.0`, and is configured per package on
npmjs.com by matching **org/user + repo + workflow filename** (`release.yml`). Two operational traps
from that page:

- a new trusted-publisher config **expires if its first successful publish is not completed within 2
  days**;
- configs created after 2026-09-03 default to allowing `npm stage publish` only; you must opt in to
  direct `npm publish`, or the CLI's plain `npm publish` will be rejected.

### Does provenance work with `GITHUB_TOKEN` only (no `NPM_TOKEN`)?

**No — `GITHUB_TOKEN` is not an npm registry credential.** Two separate things are involved:

1. **Signing**: needs a GitHub OIDC token (`id-token: write`). `GITHUB_TOKEN` alone does not mint it.
2. **Registry auth**: still needs either an npm token, or an npm **trusted publisher** configured for
   this exact workflow.

You can drop `NPM_TOKEN` completely, but only by replacing auth with **trusted publishing** (OIDC
exchange). `GITHUB_TOKEN` by itself authenticates to the GitHub API, never to `registry.npmjs.org`.
For completeness: npm's own example pairs `--provenance` with `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}`
— i.e. provenance does **not** remove the need for a token unless trusted publishing is in play.

For this repo the practical ordering is: ship token-based publishing first (fewer moving parts, no
npmjs.com setup), then migrate to trusted publishing to delete the secret. Both are compatible with
action v2; only the auth block in the workflow changes.

---

## 5. Known pitfalls

1. **v1 + CLI 3 = silent loss of releases and tags.** v1 parses:
   ```ts
   let newTagRegex = /New tag:\s+(@[^/]+\/[^@]+|[^/]+)@([^\s]+)/;
   ```
   (<https://github.com/changesets/action/blob/v1/src/run.ts>) The literal `New tag:` is printed by
   CLI 2.29.7 (`package/dist/changesets-cli.esm.js:987,992`) but **absent from CLI 3.1.0**
   (`grep -r "New tag" package/dist` over the 3.1.0 tarball → no matches; the replacement is the
   `git-tag` NDJSON event). Result: publish succeeds, `published: false`, no GitHub release, no tag
   pushed by the action. Also, v1 has no CLI-v3 guard — it only picks `bump` vs `version` based on
   `semverLt(version, "2.0.0")`.

2. **Version commits/PRs don't trigger CI.** *"By default, PRs created by GitHub Actions do not trigger
   workflows for the PR."* The version PR is pushed with `GITHUB_TOKEN`, so its `pull_request` checks
   never run. To get CI on the version PR, pass a **PAT or GitHub App token** through `github-token`.
   (<https://changesets.dev/guide/automating#run-github-actions-for-version-prs>)

3. **`[skip ci]` will eat your publish run.** The same docs section warns: *"make sure version commits
   and merge commits do not contain `[skip ci]` ... This may happen when configuring the `commit-message`
   ... or the Changesets `commit` config's `skipCI` option, which could cause tests or publish steps to
   not execute."* Since `commit: true` implies `skipCI: "version"`, keep `commit: false`.

4. **`changeset version` needs usable git history.** Changelog entries are built from the commit that
   *added* each changeset file (`getCommitsThatAddFiles()`, using `git log --diff-filter=AC --follow
   --max-count=1`). On a shallow clone the parent SHA is missing, so the function **deepens the clone
   by 50 commits at a time** until it can resolve parents. It works, but it is slow and can hit auth
   limits. Use `fetch-depth: 0` on checkout (v1's README said this explicitly: *"This makes Actions
   fetch all Git history so that Changesets can generate changelogs with the correct commits"*).
   `baseBranch` also needs the base branch ref to exist locally for `merge-base`
   (*"Failed to find where HEAD diverged from ... Does it exist and it's synced with remote?"*).

5. **Publishing only happens on the run that has no changesets.** With changesets present the action
   takes the `version` branch and never publishes. Publishing therefore happens exactly once, on the
   push that merges the version PR (which deletes the `.changeset/*.md` files). A manual re-run of an
   old run will not republish.

6. **`prepublishOnly` interplay.** The CLI delegates to `npm publish`, so `prepublishOnly` **does**
   run — `packages/cffn`'s `"prepublishOnly": "vp run build"` will fire. But it does **not** run for
   `npm pack`/`--from-pack-dir`, and the CLI warns that with `publishConfig.directory` you cannot rely
   on publish lifecycle scripts to build:
   > "When relying on this, it's important to prebuild the `publishConfig.directory` before running the
   > publish command. It's not possible to rely on regular lifecycle publish scripts for that."
   Build explicitly in the workflow so the artifact exists before any publish strategy runs.

7. **Chunking and PR/diff size.** Publishing proceeds in **topological chunks** off the dependency
   graph; *"Generic failures are reported and prevent later chunks from publishing"*
   (`packages/cli/src/commands/publish/README.md`). One broken package blocks downstream ones. On the
   PR side, the body is hard-capped at 60 000 characters by GitHub
   (`body is too long (maximum is 65536 characters)`) and the action degrades the content in two
   stages. Neither matters much with a single package, but matters if the package gains siblings.

8. **`ignore` is not the tool for private packages.** See §2: private packages are skipped by
   `shouldSkipPackage`; `ignore` is *"designed for temporary use"*, and mixing an ignored package with
   a released one in the same changeset makes publishing fail.

9. **`"private": true` handling.** v3 default is `{version: false, tag: false}`, so private
   workspaces stay out of the release entirely. The invalid combination
   `privatePackages: {version: false, tag: true}` fails config validation outright. Also note
   `shouldSkipPackage` returns true for any package **without a `version` field** — which is why
   `apps/docs` and `examples/playground` (no `version`) can never be published even if unprivated.

10. **Old input names now throw.** Migration from any v1 workflow must rename
    `publish→publish-script`, `version→version-script`, `commit→commit-message`, `title→pr-title`,
    `branch→pr-base-branch`, `prDraft→pr-draft`, `createGithubReleases→create-github-releases`,
    and replace `commitMode` with `push-with-git-cli`. Passing `GITHUB_TOKEN` in `env:` alongside a
    different `github-token` throws.

11. **`@changesets/changelog-github` needs a token even for `changeset version`.** It throws
    *"Please create a GitHub personal access token ... with \`read:user\` and \`repo:status\`
    permissions"* when `GITHUB_TOKEN` is unset
    (<https://github.com/changesets/changesets/blob/main/packages/get-github-info/src/index.ts>).
    Inside the action that env var is injected for you (`env: {...process.env, GITHUB_TOKEN:
    github.getToken()}`), so CI is fine — but a **local** `vp changeset version` fails without a token.
    Use `@changesets/cli/changelog` if that is unacceptable.

12. **Node/ESM floors.** CLI 3 requires `^22.11 || ^24 || >=26` and is ESM-only; this repo declares
    `"engines": { "node": ">=22.18.0" }` and CI uses Node 24, so it is compatible. Do not run the CLI
    on Node 20.

13. **First publication details for `@cffn/cffn`.** The unscoped name `cffn` is rejected by the
    registry as confusable with `cfb`/`cn`/`cron` (`403 Package name too similar`), so the package is
    scoped. `@cffn/cffn` is unclaimed, but the `@cffn` scope must exist as an npm organization before
    the first publish (`GET /-/org/cffn/user` → 404 `Scope not found`). The package itself is
    unpublished (`GET https://registry.npmjs.org/@cffn%2Fcffn` → 404). Starting at `0.0.0`, a first
    `patch` changeset yields `0.0.1`; use a `minor` changeset if you want the first public release to
    be `0.1.0`.

14. **Initialise the folder properly.** There is no `.changeset/` directory yet. Either run
    `vp exec changeset init` or hand-write `config.json` (as shipped; validated with
    `vp exec changeset status`). `.changeset/README.md` is optional documentation, not required.

15. **`devEngines.packageManager` breaks npm, and `changeset publish` is npm.** This repo pins
    `devEngines.packageManager` to Bun with `onFail: "download"`. npm maps `download` to an **error**
    it cannot satisfy (`download` is turned into `error` by npm itself), so *every* npm command run
    under the repo root fails with `EBADDEVENGINES` — including the `npm info` and `npm publish`
    that `changeset publish` spawns. Verified locally: `changeset publish-plan` exits 1 without a
    bypass, and succeeds with one. Options and what shipped:
    - `NPM_CONFIG_FORCE=true` (shipped, scoped to the release step): npm downgrades the failure to a
      warning and disables its own republish guards. Changesets queries the registry first and only
      publishes versions it sees as missing, and always passes an explicit `--tag`, so the lost npm
      guards are redundant on this path. Workflow-scoped, no repo-wide change.
    - Rewriting `devEngines.packageManager` → `packageManager: "bun@1.4.5"` fixes it repo-wide
      (npm does not read `packageManager`; Vite+ prefers it for detection), but changes
      package-manager resolution for every contributor and CI job, and Corepack-enabled machines
      would reject `bun@…`. Not done; out of scope for publishing.
    - `NPM_CONFIG_GLOBAL=true` also bypasses the check, but switches npm to global mode (`-g`) for
      publish, which is wrong semantics for this repo. Rejected.

---

## 6. Shipped `release.yml`

Design goals: version PR on every push to `main`; publish only after the version PR merges; the whole
publish path disappears when `NPM_TOKEN` is unset; a publish is never cancelled mid-flight.

Key decisions:

- **One root-action step, with a conditional `publish-script`.** The action branches on state, not on
  our gate: changesets present → version PR; none present → run `publish-script`. Setting
  `publish-script: ${{ env.NPM_TOKEN != '' && 'vp exec changeset publish' || '' }}` makes the
  token-less run structurally incapable of publishing (empty input = "no publish script" branch in the
  action), while a token-bearing run versions *or* publishes as the repo state dictates. A second
  `/publish` sub-action step was rejected: it publishes on **every** push, so a push that adds a
  changeset would publish the not-yet-bumped version before the Version Packages PR merges.
- **`vp exec`, not `npx`.** `npx` is `npm exec`, which trips the same `EBADDEVENGINES` gate as publish
  itself; `vp exec changeset publish` resolves `node_modules/.bin/changeset` directly and inherits
  `CHANGESETS_OUTPUT`, `GITHUB_TOKEN`, and `NPM_CONFIG_FORCE`.
- **Gating uses `env`, not `secrets`.** GitHub does not allow secrets in `if:`/`with:` expressions, so
  `NPM_TOKEN` is mirrored at job level and interpolated there. An unset secret expands to `''`.
- **No `GITHUB_TOKEN` env var** — v2 throws if it disagrees with `github-token`.
- **`NPM_CONFIG_FORCE: "true"` on the action step** because of pitfall 15 (npm refuses to run under
  the root Bun `devEngines` pin).
- **npm auth is a token-gated `.npmrc` step**, not `setup-vp`'s `registry-url`: the latter writes a
  placeholder token into `.npmrc` even on token-less runs, which `vp install` then reads.
- **`id-token: write` is granted unconditionally.** npm prefers an OIDC exchange over `.npmrc` and
  silently falls back to the token when no trusted publisher matches, so the permission is harmless
  before trust is configured and required after (see "Authenticating the publish").
- `cancel-in-progress: false` because cancelling between "published" and "tagged" is unrecoverable.

The shipped file is `.github/workflows/release.yml`; it passes `actionlint` and was exercised as
described in "Verification" below.

### Authenticating the publish: what the first real run proved

The first `Release` run on `main` (workflow run 48038318622, `@cffn/cffn@0.1.0` attempt) failed at `npm publish`
with:

```
└ EOTP: This operation requires a one-time password.
   Open this URL in your browser to authenticate: https://www.npmjs.com/auth/cli/...
```

Read what this rules out. `@cffn/cffn` was found missing in the registry, `EOTP` is not `E401`/`ENEEDAUTH`,
and modern npm emits an interactive-auth URL only after it accepted the credential. **The token was
valid; the registry demanded a second factor.** npm's rule: *"All packages now require two-factor
authentication (2FA) or a granular access token with bypass 2FA enabled for creating and publishing
packages."* Bypass 2FA is chosen **at token creation** and cannot be changed afterwards, and a GitHub
runner has no way to answer a one-time password. So a token without that flag can never publish.

Both token paths are also on a clock: bypass-2FA granular tokens lose direct publishing in **January
2027**, and *"Require two-factor authentication and disallow tokens"* at the package level disables
granular tokens regardless of their bypass setting.

**Trusted publishing** is the durable answer: npm exchanges the workflow's OIDC token for a short-lived
credential and attaches provenance automatically (public repo + public package). Requirements: npm CLI
≥ 11.5.1, Node ≥ 22.14.0 (the runner resolves Node 24.23.0 → npm 11.21.3, so both hold), and
`id-token: write`, which the shipped workflow now grants.

One bootstrap constraint, verified in the docs and in practice: *"Package must exist: The package you're
configuring must already exist on the npm registry."* The package is still unpublished (`GET
https://registry.npmjs.org/@cffn%2Fcffn` → 404), so trust cannot be registered yet. The first version therefore
needs a one-off interactive publish by the maintainer, after which trusted publishing is registered and
the workflow takes over. A new trust record expires if it does not complete a successful publish within
2 days, so create it after the package exists and the workflow is on `main`.

## Verification performed

- `actionlint .github/workflows/release.yml` → exit 0.
- `vp exec changeset status` with the shipped config → valid config, no changesets.
- `changeset publish-plan` → **exit 1** without a bypass, prints `Invalid name "bun" does not match
  "npm"`; **exit 0** with `NPM_CONFIG_FORCE=true`, reporting `@cffn/cffn@0.0.0` unpublished (pitfall 15).
- `changeset version` in a scratch copy with git history, one `minor` changeset, and a real
  `GITHUB_TOKEN` → `@cffn/cffn` 0.0.0 → 0.1.0, `packages/cffn/CHANGELOG.md` written, `apps/*` and
  `examples/*` untouched (private packages are skipped).
- Full publish path against a local stub registry: `changeset publish` → `npm info` 404 → `npm publish`
  succeeded → local git tag → `CHANGESETS_OUTPUT` emitted
  `{"type":"git-tag","tag":"@cffn/cffn@0.1.0","packageName":"@cffn/cffn"}`, the exact event v2 parses. Without
  `.npmrc` the same command failed `ENEEDAUTH`, which is why auth is token-gated.
- `npm publish --dry-run` in `packages/cffn` with `NPM_CONFIG_FORCE=true` → tarball contains
  `dist/index.mjs`, `dist/index.d.mts`, `package.json`; `prepublishOnly` built `dist` first.
- First real workflow run (48038318622, on `main` after the Version Packages PR merged): the version
  PR flow, registry lookup, tarball build, and `.npmrc` auth all worked; `npm publish` ended in
  `EOTP`. That is the registry demanding a second factor, i.e. an account/token setting, not a defect
  in the workflow. Fix path documented under "Authenticating the publish".
- `actionlint` still passes with `id-token: write` added.

## Decisions

**1. Packages to install (root `devDependencies`).**

```
@changesets/cli@^3.1.0
@changesets/changelog-github@^2.0.1
```

Both verified as latest on 2026-12-08. CLI 3.1.0's engines (`node ^22.11 || ^24 || >=26`,
`npm >=10.9.0`) are satisfied by the existing Node 24 CI. Installed as root devDependencies; the action
requires `@changesets/cli` resolvable from the repo root (`require.resolve("@changesets/cli/bin.js",
{ paths: [cwd] })`), verified locally.

**2. Action version: `changesets/action@v2.1.2`.** **Not v1** — v1 is maintenance-only and, paired
with CLI 3, silently drops GitHub releases and tag pushes because it greps `New tag:`, which CLI 3 no
longer prints (pitfall 1). Pinned to the exact release tag rather than the moving `@v2` branch.

**3. `.changeset/config.json`** ships:

```json
{
    "$schema": "https://unpkg.com/@changesets/config@4.1.0/schema.json",
    "changelog": ["@changesets/changelog-github", { "repo": "RayhanHamada/cffn" }],
    "access": "public",
    "baseBranch": "main",
    "bumpVersionsWithWorkspaceProtocolOnly": true,
    "privatePackages": { "version": false, "tag": false }
}
```

Defaults cover the rest (`commit: false`, `updateInternalDependencies: "patch"`, empty
`fixed`/`linked`/`ignore`). `apps/docs` and `examples/playground` need no `ignore` entries: they are
`private` **and** have no `version` field, so `shouldSkipPackage()` excludes them.

**4. `release.yml`.** As in §6: single `changesets/action@v2.1.2` step, conditional `publish-script`,
`fetch-depth: 0`, `persist-credentials: false`, `cancel-in-progress: false`, step-level npm auth gated
on the token, `NPM_CONFIG_FORCE` workaround.

**5. NPM_TOKEN-missing skip strategy.** Job-level `env.NPM_TOKEN` mirror; the publish script expression
collapses to `''` without a token, and the action's `!hasChangesets && !hasPublishScript` branch logs
*"No changesets present ... Not publishing because publish-script is not set."* and exits 0. Version
PRs keep working. Documented in `README.md` under "Releasing".

**6. Repo prerequisites to enable once (not code changes).**

- Settings → Actions → General → enable *"Allow GitHub Actions to create and approve pull requests"*
  (the action creates the Version Packages PR with `GITHUB_TOKEN`).
- Add the `NPM_TOKEN` repository secret to enable publishing. Optionally a PAT/GitHub App token as
  `github-token` so the version PR triggers CI (pitfall 2).
- First release: create the `@cffn` npm organization, publish once interactively, then commit a
  changeset (`vp exec changeset`, choose `minor` for `0.1.0`).
