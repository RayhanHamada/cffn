# cffn agent skills

Agent skills for [cffn](https://github.com/RayhanHamada/cffn), packaged for the open agent skills ecosystem ([skills.sh](https://skills.sh), [agentskills.io](https://agentskills.io)).

This directory is a standard discovery location: the `skills` CLI finds every `SKILL.md` one level below `skills/`, so installing the repository installs every skill listed here.

## Skills

| Skill | Use it for |
| --- | --- |
| [`cffn-durable-objects`](cffn-durable-objects/SKILL.md) | `defineDurableObject`, RPC methods, `vars` versus `storage`, lifecycle handlers, typed stubs. |
| [`cffn-workflows`](cffn-workflows/SKILL.md) | `defineWorkflow`, steps with retries/timeouts/rollback, replay rules, typed clients. |
| [`cffn-worker-handlers`](cffn-worker-handlers/SKILL.md) | Typing the Worker default export with `handlers`, including `Env` and queue message types. |
| [`cffn-testing`](cffn-testing/SKILL.md) | `createTestDoCtx` unit tests, workerd tests with `@cloudflare/vitest-plugin`, workflow introspection. |

## Install

```bash
# every skill in this repo
npx skills add RayhanHamada/cffn

# one skill, one agent
npx skills add RayhanHamada/cffn --skill cffn-durable-objects -a claude-code

# global, no prompts
npx skills add RayhanHamada/cffn --skill '*' -g -y
```

Project installs are recorded in `skills-lock.json`; restore them on another machine with `npx skills install`.

## Format

Each skill follows the [Agent Skills specification](https://agentskills.io/specification):

- `SKILL.md` with `name`, `description`, optional `license`, `compatibility`, and `metadata` frontmatter; `name` matches the folder.
- The `description` states what the skill covers and the tasks that should trigger it.
- `SKILL.md` stays under 500 lines; examples are inline because the library surface is small.

`bun run check:skills` (or `vp run check:skills`) validates frontmatter, name rules, sizes, and relative links before CI accepts a change.
