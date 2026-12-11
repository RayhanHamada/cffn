# cffn agent skills

Agent skills for [cffn](https://github.com/RayhanHamada/cffn), packaged for the open agent skills ecosystem ([skills.sh](https://skills.sh), [agentskills.io](https://agentskills.io)).

This directory is a standard discovery location: the `skills` CLI finds every `SKILL.md` one level below `skills/`, so installing the repository installs every skill listed here.

## Skills

| Skill | Use it for |
| --- | --- |
| [`cffn-durable-objects`](cffn-durable-objects/SKILL.md) | `defineDurableObject`, the `DoContext` handlers receive as `ctx`, RPC methods, `vars` versus `ctx.storage`, lifecycle handlers, typed stubs. |
| [`cffn-workflows`](cffn-workflows/SKILL.md) | `defineWorkflow`, steps with retries/timeouts/rollback, replay rules, typed clients. |
| [`cffn-worker-handlers`](cffn-worker-handlers/SKILL.md) | Typing the Worker default export with `handlers`, including `Env` and queue message types. |
| [`cffn-testing`](cffn-testing/SKILL.md) | `createTestDoCtx` unit tests, workerd tests with `@cloudflare/vitest-plugin`, workflow introspection. |

## Install

```bash
# every skill in this repo
npx skills@latest add rayhanhamada/cffn

# one skill, one agent
npx skills@latest add rayhanhamada/cffn --skill cffn-durable-objects -a claude-code

# global, no prompts
npx skills@latest add rayhanhamada/cffn --skill '*' -g -y
```

Project installs are recorded in `skills-lock.json`; restore them on another machine with `npx skills install`.

## Format

Each skill follows the [Agent Skills specification](https://agentskills.io/specification):

- `SKILL.md` with `name`, `description`, optional `license`, `compatibility`, and `metadata` frontmatter; `name` matches the folder.
- The `description` states what the skill covers and the tasks that should trigger it.
- `SKILL.md` stays under 500 lines; examples are inline because the library surface is small.

## Validate

`vp run check:skills` runs [`skill-check`](https://github.com/thedaviddias/skill-check) over this folder with `--strict`, so warnings fail too. It enforces the spec rules this repo depends on: frontmatter fields and order, `name` slug and folder match, description length and "Use when" phrasing, body line/token budget, trailing newline, and resolvable local links.

```bash
vp run check:skills                       # CI gate
vp exec skill-check check skills --fix    # apply safe fixes
```

`vp dlx skills-ref validate skills/<name>` (the reference implementation from [agentskills/agentskills](https://github.com/agentskills/agentskills)) is a second opinion when debugging a rejection.
