<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, and it invokes Vite through `vp dev` and `vp build`. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

Docs are local at `node_modules/vite-plus/docs` or online at https://viteplus.dev/guide/.

## Package Manager: pnpm only

**pnpm is the only package manager in this repository, and Vite+ is the only front door.** Never invoke `npm`, `yarn`, `bun`, `npx`, `bunx`, `pnpm dlx`, `oxlint`, `oxfmt`, `ultracite`, or `tsc` directly, and never create another lockfile. The pnpm version is pinned in `package.json` (`devEngines.packageManager`) and `pnpm-lock.yaml` is the only lockfile.

- Install, add, and remove dependencies with `vp install`, `vp add <pkg>`, and `vp remove <pkg>`.
- Format, lint, and type check with `vp check`; apply every safe fix with `vp check --fix`.
- Run a script with `vp run <name>` and a TypeScript/JavaScript file with `vpx <file>`.

## Built-in Commands vs Scripts

`vp <name>` runs a built-in command. `vp run <name>` runs a `package.json` script or a `vite.config.ts` task. Scripts cannot overwrite built-ins, so `vp dev` and `vp run dev` may do different things. Check `package.json` and `vite.config.ts` first, and run `vp run <name>` when the project defines a script or task with that name.

## Running Scripts

Run TypeScript and JavaScript files with `vpx <file>`, for example `vpx ./scripts/seed.ts --dry-run`. It handles enums, decorators, JSX, and tsconfig `paths`, so do not add `tsx` or `ts-node` to run scripts. `vpx --watch <file>` reruns the file when a file it uses changes, in place of `tsx watch`. `vp node <file>` runs plain Node.js.

## Tool Versions

Run `vp toolchain` to show versions and relationships in the active Vite+
release. Add a tool name to select part of the graph. For example, run
`vp toolchain vite`. Use `--global` to ignore the local `vite-plus` package. Use
`vp why <package>` to show the package-manager dependency graph.

## Review Checklist

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to format, lint, type check and test changes.
- [ ] Check if there are `vite.config.ts` tasks or `package.json` scripts necessary for validation, run via `vp run <script>`.
- [ ] If setup, runtime, or package-manager behavior looks wrong, run `vp env doctor` and include its output when asking for help.

<!--VITE PLUS END-->

# Ultracite Code Standards

This project uses **Ultracite**, a zero-config preset that enforces strict code quality standards through automated formatting and linting.

## Quick Reference

- **Format, lint, and type check**: `vp check`
- **Apply fixes**: `vp check --fix`
- **Diagnose setup**: `vp env doctor`

Oxlint + Oxfmt (the underlying engine) provides robust linting and formatting. Most issues are automatically fixable.

---

## Core Principles

Write code that is **accessible, performant, type-safe, and maintainable**. Focus on clarity and explicit intent over brevity.

### Type Safety & Explicitness

- Use explicit types for function parameters and return values when they enhance clarity
- Prefer `unknown` over `any` when the type is genuinely unknown
- Use const assertions (`as const`) for immutable values and literal types
- Leverage TypeScript's type narrowing instead of type assertions
- Use meaningful variable names instead of magic numbers - extract constants with descriptive names

### Modern JavaScript/TypeScript

- Write functions as arrow functions assigned to `const`, and define them above where they're used
- Prefer `for...of` loops over `.forEach()` and indexed `for` loops
- Use optional chaining (`?.`) and nullish coalescing (`??`) for safer property access
- Prefer template literals over string concatenation
- Use destructuring for object and array assignments
- Use `const` by default, `let` only when reassignment is needed, never `var`

### Async & Promises

- Always `await` promises in async functions - don't forget to use the return value
- Use `async/await` syntax instead of promise chains for better readability
- Handle errors appropriately in async code with try-catch blocks
- Don't use async functions as Promise executors

### React & JSX

- Use function components over class components
- Call hooks at the top level only, never conditionally
- When a hook dependency rule fires, first check whether the effect is needed, and whether adding the dependency changes when it runs
- Use the `key` prop for elements in iterables (prefer unique IDs over array indices)
- Nest children between opening and closing tags instead of passing as props
- Don't define components inside other components
- In JSX, work out a multi-way condition in a variable or helper above the `return`, not in a chain of ternaries

### Accessibility

- Use semantic HTML first; add ARIA only when no native element fits
- Provide meaningful alt text for images
- Use proper heading hierarchy
- Add labels for form inputs
- Make anything clickable a `<button>` or a link, so it works from the keyboard; don't add key handlers to a `<div>`
- Use semantic elements (`<button>`, `<nav>`, etc.) instead of divs with roles

### Error Handling & Debugging

- Remove `console.log`, `debugger`, and `alert` statements from production code
- Throw `Error` objects with descriptive messages, not strings or other values
- Use `try-catch` blocks meaningfully - don't catch errors just to rethrow them
- Prefer early returns over nested conditionals for error cases

### Code Organization

- Keep functions focused and under reasonable cognitive complexity limits
- Extract complex conditions into well-named boolean variables
- Use early returns to reduce nesting, and put braces around every `if` body, including a one-line guard
- Use a single ternary for a choice between two values. For three or more outcomes, use early returns or a lookup; never nest ternaries
- Group related code together and separate concerns
- Avoid import cycles; move shared code into a module both sides import
- Don't leave TODO or FIXME comments in new code. For an existing one, do the task, delete it if it's done, or leave it; never reword it to get past the linter

### Security

- Add `rel="noopener noreferrer"` when using `target="_blank"` on links
- Avoid `dangerouslySetInnerHTML` unless absolutely necessary
- Don't use `eval()` or assign directly to `document.cookie`
- Validate and sanitize user input

### Performance

- Avoid spread syntax in accumulators within loops
- Use top-level regex literals instead of creating them in loops, unless the regex has the `g` or `y` flag (a shared one keeps its position between calls)
- Avoid barrel files (index files that only re-export other modules) inside an app; a package's entry point is fine
- Use proper image components (e.g., Next.js `<Image>`) over `<img>` tags

### Framework-Specific Guidance

**Next.js:**

- Use Next.js `<Image>` component for images
- Use `next/head` or App Router metadata API for head elements
- Use Server Components for async data fetching instead of async Client Components

**React 19+:**

- Use ref as a prop instead of `React.forwardRef`

**Solid/Svelte/Vue/Qwik:**

- Use `class` and `for` attributes (not `className` or `htmlFor`)

---

## Testing

- Write assertions inside `it()` or `test()` blocks
- Avoid done callbacks in async tests - use async/await instead
- Don't use `.only` or `.skip` in committed code
- Keep test suites reasonably flat - avoid excessive `describe` nesting

## When Oxlint + Oxfmt Can't Help

Oxlint + Oxfmt will catch most mechanical issues automatically. Focus your attention on:

1. **Business logic correctness** - Oxlint + Oxfmt can't validate your algorithms
2. **Meaningful naming** - Use descriptive names for functions, variables, and types
3. **Architecture decisions** - Component structure, data flow, and API design
4. **Edge cases** - Handle boundary conditions and error states
5. **User experience** - Accessibility, performance, and usability considerations
6. **Documentation** - Add comments for complex logic, but prefer self-documenting code

---

Most formatting and common issues are automatically fixed by Oxlint + Oxfmt. Run `vp check --fix` before committing to ensure compliance.

---

# CI

`.github/workflows/ci.yml` runs build → `check:skills` → `vp check` → test on pushes to any branch except `main`, plus manual dispatch. Pull requests get the branch-push run, so there is no separate `pull_request` trigger. `voidzero-dev/setup-vp` installs Vite+ and Node.js 24. Every step passes `--no-cache`: a cached rebuild can skip `cffn/dist` and `.cloudflare/types`, which the next step reads. Reproduce the gate locally with `vp run ready`.

`.github/workflows/release.yml` runs on `main` pushes and manual dispatch. It opens or updates the **Version Packages** PR; when that PR merges, the same run publishes any version missing from the registry. The `docs` job deploys `apps/docs` to production only for the run that published, or on a manual dispatch. `apps/docs` and `skills/` edits therefore go live with the next release rather than on their own.

`.github/workflows/docs-preview.yml` deploys a Cloudflare preview for other branches when `apps/docs/**`, `skills/**`, or the workflow itself changes. Both deploy jobs skip when `CLOUDFLARE_API_TOKEN` is unset.

# Releasing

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

    `NPM_CONFIG_FORCE` is required for the reason described at the end of this section. `pnpm publish --access public --tag latest` also works and needs no override, but it does not build `dist` first, so run `vp run @cffn/cffn#build` beforehand. Answer the 2FA prompt npm prints (or run `npm login` first).
- **`NPM_TOKEN`.** The token must be a granular access token created with **Bypass 2FA** enabled; any other token is rejected with `EOTP`/`E401`, and GitHub Actions cannot answer a one-time password. This path is deprecated: npm removes direct publishing with bypass-2FA tokens in January 2027.

The npm scope `@cffn` must exist as an npm organization (or user) that owns the package before the first publish. Create it once on npmjs.com under the publishing account, then `npm publish` from `packages/cffn` resolves `@cffn/cffn` inside it.

When neither is configured, the workflow still opens Version Packages PRs, and merging one neither publishes nor fails — the release resumes once authentication is available.

`NPM_CONFIG_FORCE` is set on the release step: `changeset publish` shells out to `npm`, and the root `devEngines.packageManager` pins pnpm, which npm refuses to satisfy (`EBADDEVENGINES`). Changesets still checks the registry first, so already-published versions are never republished.
