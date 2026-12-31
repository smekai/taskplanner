# TaskPlanner — Development Guide

VS Code / Cursor extension for markdown task tracking under `.tasks/`. Core is VS Code-free; MCP server ships as `@smekai/taskplanner`.

**Stack:** TypeScript (strict), esbuild, Vitest, ESLint, Prettier.

**Layout:** one folder per harness on a shared core. `src/core/` (domain library), `mcp/` (MCP server + npm package), `views/vscode/` (VS Code / Cursor extension), `views/mcp-app/` (board inside MCP hosts), `views/claude/`, `views/cursor/`, `views/codex/` (one plugin per host, each with its own skills and built files), `test/core/` (core tests), `dist/`. Each folder has a short `CLAUDE.md`. Claude has two ship folders: `views/claude/plugin/` (skills-only directory package) and `views/claude/full/` (repository marketplace: mod, MCP server, board); sources stay beside them.

**Harnesses:** a harness imports only `src/core/` and itself; duplicating code between harnesses is fine. `eslint.config.js` enforces it.

```bash
npm install && npm run build && npm run typecheck && npm test && npm run lint
npm run check            # typecheck, lint and test; no build
npm run package          # VSIX
npm run release:check    # full pre-release gate
```

**Changelog:** on Done, one line under `## [Unreleased]` in CHANGELOG.md (user perspective, task ID).

**Versioning:** every commit bumps patch via `.githooks/pre-commit` (`scripts/bump-version.js`). Use `--no-verify` only when the exact version was already set and validated.

**Architecture:** one markdown file per state; config in `.tasks/config.json`; dates UTC via `src/core/util/time.ts` (`YYYY-MM-DD` / `YYYY-MM-DD HH:MM` only). Config migrations that add a state run once, gated on the schema `version`, so a board that later removes that state (e.g. Recurring) keeps it removed. Several processes write to one board: every change goes through `TaskStore.change` (settings: `ConfigManager.change`), which takes `.tasks/.write-lock`, reads the files again, and writes only if they are still what it read, because editors take no lock. `recordRun` only appends to the run log and takes no lock. A waiting process removes a lock only when its owner is dead, never by age. Runs of recurring tasks are local: `.tasks/local/RUNS.md`, kept out of git by `.tasks/.gitignore`. `TaskStore` changes the board; `BoardContents` holds what was read from it, tasks as markdown has them. Logged runs are merged only into what `TaskStore` returns, so no board write puts runs back into markdown; the Claude pane does the same merge with `src/core/parser/runLog.ts`.

**Code standard:** shared rules live in `docs/AI_CODE_STANDARD.md`. The `code-quality` skill (`.claude/skills/code-quality/SKILL.md`) keeps only what is specific to this repository; `/code-quality` runs a quality pass against both.

**Before a PR:** run the `pre-review` skill (`.claude/skills/pre-review/SKILL.md`): the release gate plus the Claude plugin directory rules. Never create a PR while it fails; commits don't need it.

**Limits:** `npm run lint` fails on a function over 50 lines, cyclomatic complexity over 10, blocks nested more than 3 deep, more than 4 parameters, a nested ternary, a nano-function, or a call chain deeper than 5 in one file; tests are exempt. A chain across files deeper than 10 is a warning. Split by meaning, not by count. A flat exhaustive `switch` may stay with an `eslint-disable-next-line complexity`; today that is only `runPress` in the Claude pane.

**Comments:** `npm run lint` fails on comments in `src/`, `mcp/src/`, `views/vscode/src/`, `views/mcp-app/` and `views/claude/mod/src/`; tests are exempt (machine directives exempt; `WHY:` escape hatch). Prefer clearer names over comments.

Before calling a change done, run `npm run check`.

<!-- TASKPLANNER:START -->

# TaskPlanner — AI Agent Instructions

Tasks live as markdown under `.tasks/`. Prefer the MCP tools over hand-editing whenever they are available.

## States

- **Backlog** → `BACKLOG.md`
- **Next** → `NEXT.md`
- **In Progress** → `IN_PROGRESS.md`
- **Done** → `DONE.md`
- **Rejected** → `REJECTED.md`
- **Recurring** → `RECURRING.md`

- **Work Log** → `WORK_LOG.md` (optional; not a task state)
- Archived Done tasks may live under `.tasks/archive/` when `archiveDoneAfterDays` is set — grep there before concluding a task never existed.

## Format

```markdown
## TASK-001: Task title here

**Priority:** P1 | **Tags:** tag1, tag2

Description text in markdown.

---
```

ID prefix: `TASK`. Priorities: P0, P1, P2, P3, P4.

## Tools

| Tool                                     | Use for                                                                                       |
| ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| `taskplanner_list` / `taskplanner_board` | Find work / board overview                                                                    |
| `taskplanner_get`                        | Full task                                                                                     |
| `taskplanner_create`                     | Create (allocates ID)                                                                         |
| `taskplanner_move`                       | Change state                                                                                  |
| `taskplanner_update`                     | Title, description, priority, tags, epic, assignee, waiting-until, schedule (`repeats`), plan |
| `taskplanner_record_run`                 | Record one run of a recurring task                                                            |

Check once per session whether the tools are available, and say which way you are working. **If they are available, do not hand-edit these files.** Instructions below that describe editing markdown are the fallback only.

If the TaskPlanner tools are not available, the host reads `.mcp.json` (Codex: `.codex/config.toml`) and this repo has none, ask before adding a `taskplanner` server with `npx -y @smekai/taskplanner` (Setup menu can write it too). Humans may edit the markdown freely; agents with working tools must not — hand-edits desynchronise `nextId` and corrupt encodings.

## Workflow

1. **Pick** from Backlog/Next (highest priority, or as specified). Skip any task whose `**Waiting until:**` date has not arrived.
2. **Move** to In Progress — `taskplanner_move`, otherwise cut the section from the source file and paste it into IN_PROGRESS.md.
3. **Write a plan** — `### Plan` under the task heading (see below).
4. **Implement.**
5. **Move** to Done — trim `### Plan` to a done-summary, append a short WORK_LOG entry if that file exists, and a CHANGELOG entry under `## [Unreleased]` if the project uses that rule.

### Planning Requirement

Before coding, add a short `### Plan` (3–7 bullets: changes, key files, risks) under the task in IN_PROGRESS.md. Write it **before** you start. When moving to Done, **trim `### Plan` to a done-summary** — keep the section.

### Work Log

If `.tasks/WORK_LOG.md` exists, append one short entry at the top when moving to Done:

```markdown
## TASK-001 — YYYY-MM-DD

**What:** One-line summary.
**Decisions:** Key choices (skip if none).
**Outcome:** Result or follow-ups (skip if obvious).

---
```

3–5 lines; skip empty fields. Detail belongs in the task's `### Plan`.

### Recurring tasks

A task with `**Repeats:**` (a cron schedule in UTC, e.g. `0 7 * * *`) is work that never finishes; it lives in the Recurring state. It is due when its schedule has fired since its last run; `taskplanner_list` with `due: true` lists those. To run one, do the work and record it with `taskplanner_record_run` and a one-line result. Never move it to In Progress or Done, and do not add a plan. TaskPlanner does not start runs itself; a scheduler does.

Runs are kept in `.tasks/local/RUNS.md`, which `.tasks/.gitignore` keeps out of git, so a run never changes a tracked file. A fresh clone or another worktree has no history, and its recurring tasks show as due. Without tools, the last run is the task's latest time in that file. Record a run by adding one line at the end, `- TASK-001 — YYYY-MM-DD HH:mm — one line` (UTC), and make sure `.tasks/.gitignore` has the line `local/`. A task that still has `**Last run:**` or `### Runs` comes from an older version: add those runs to the file the same way and delete them from the task.

## Mandatory checklist

- **In Progress:** The task must actually **move** into IN_PROGRESS.md before substantive work — not only be described as moving. Use `taskplanner_move`; without it, cut the whole `##` section and its `---` by hand.
- **Done:** Move the task into DONE.md; add CHANGELOG under `## [Unreleased]` when the project uses that rule.
- **Plan:** The `### Plan` block must exist in IN_PROGRESS **before** coding, and should be **trimmed to a short done-summary** when you move the task to DONE.
- **Work log:** If WORK_LOG.md exists, one short entry at the top on Done.

## Creating a task

Prefer `taskplanner_create` (it allocates the ID). Fallback without tools:

1. Read `.tasks/config.json` for `nextId` / `idPrefix`.
2. ID = `{idPrefix}-{nextId padded to 3 digits}` (e.g. `TASK-015`).
3. Increment `nextId` and save.
4. Write into BACKLOG.md (or the file the user names):

```markdown
## TASK-001: Task title

**Priority:** P2
**Tags:** tag1, tag2
**Updated:** YYYY-MM-DD HH:mm

Description.

---
```

- Priority required (default P2). Optional `**Waiting until:** YYYY-MM-DD` for externally blocked work.
- Tags optional: core, ui, feature, docs, setup, refactor, testing, ci. Set **Updated**. Insert at the **top** after the `# Heading`. Order within a file carries no meaning — never reorder to match priority. End with `---`. Multiple creates: bump the ID each time.

## Rules

- Prefer tools over hand-edits. Do not change task IDs or touch tasks you are not working on.
- Keep `---` between tasks. Hand-moves: remove the whole section (including `---`) from the source; read/write UTF-8.

<!-- TASKPLANNER:END -->
