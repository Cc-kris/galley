# sirius-supervisor — Claude Skill

A Claude Code skill that lets Claude manage your local Sirius desktop
orchestrator through the `sirius` CLI: inspect what is running, start or
continue sessions, split work into a Project-backed group, wait for
results, archive / restore / move sessions, switch a session's model, or
run a Sirius Goal after your confirmation — all from a Claude
conversation.

> **Need Sirius first.** This skill assumes you have Sirius installed and
> have launched it at least once (so the CLI discovery file at
> `~/.config/sirius/cli-path` exists). Get it at
> https://github.com/wangjc683/sirius.

## Install

Claude Code loads skills from `~/.claude/skills/`. Pick whichever you
prefer:

### Symlink (recommended if you cloned this repo)

```bash
ln -sfn "$(pwd)/.claude/skills/sirius-supervisor" ~/.claude/skills/sirius-supervisor
```

Re-syncs automatically when you `git pull`.

### Copy

```bash
mkdir -p ~/.claude/skills
cp -R .claude/skills/sirius-supervisor ~/.claude/skills/sirius-supervisor
```

Re-copy after `git pull` to pick up upstream changes.

### Verify

Open a new Claude Code session, run `/help` (or just ask Claude what
skills are loaded). `sirius-supervisor` should appear in the available
skills list.

## Usage

Once installed, trigger phrases like these load the skill automatically:

- 「帮我看看 Sirius 现在跑什么」
- 「开个 Sirius session 跑 X 任务」
- 「把那个 session archive 一下」
- "what's running in Sirius?"
- "spin up a Sirius session that does X"
- "switch the LLM on session sess_xxx to claude-sonnet-4-6"

The skill resolves the CLI path from the discovery file, follows the
bundled Supervisor SOP, runs the appropriate `sirius` subcommand, and
classifies any error by exit code. Reversible actions (stopping or
archiving a session) are done directly with the undo path reported;
irreversible or outward-facing ones (`project delete`, publishing,
credentials, payment, commit/push, broad file edits) get an impact summary
and wait for your approval first.

## Files

| Path | What |
|---|---|
| `SKILL.md` | The thin skill body Claude reads on trigger: identity, host-specific notes, and a pointer to the SOP. The procedure itself is not restated here. |
| `references/sirius-supervisor-sop.md` | The operating procedure (verbatim copy of `docs/integrations/sirius-supervisor-sop.md`, CI-checked). |
| `references/sirius-supervisor-reference.md` | Detailed commands, Goal (v2), origin fields, boundaries (verbatim copy of `docs/integrations/sirius-supervisor-reference.md`, CI-checked). |

## Schema + stability

This skill targets **Sirius CLI `schemaVersion: 2`** (since `v0.5.0`). Only
the `goal` family is `2`-only; every other command still answers `1`.
Changes within a version are additive-only; a breaking change bumps the
version and ships as a new skill version.

## Updates

The canonical SOP lives in [`docs/integrations/sirius-supervisor-sop.md`](https://github.com/wangjc683/sirius/blob/main/docs/integrations/sirius-supervisor-sop.md)
and the full reference lives in [`docs/integrations/sirius-supervisor-reference.md`](https://github.com/wangjc683/sirius/blob/main/docs/integrations/sirius-supervisor-reference.md).
When either updates, the `references/` copies in this skill are re-synced
(CI fails otherwise) — pull the latest skill version.

## See also

- [Sirius Agent API](https://github.com/wangjc683/sirius/blob/main/docs/agent-api/README.md) — full command schema
- [Sirius architecture principles](https://github.com/wangjc683/sirius/blob/main/AGENTS.md) — why Sirius is localhost-only and your data never leaves your machine
