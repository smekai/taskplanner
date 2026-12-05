# Work Log

Top-level trace of completed work and key decisions. One entry per task moved to Done — newest at top. Keep entries short (3–5 lines); detailed steps stay in each task's `### Plan` in `DONE.md`. Older entries live under `.tasks/archive/`.

**Entry template** (insert after this header, before existing entries):

```markdown
## TASK-### — YYYY-MM-DD
**What:** One-line summary of what was delivered.
**Decisions:** Key choices made and why (skip if none).
**Outcome:** Result or follow-ups (skip if obvious from What).

---
```

---

## TASK-098 — 2026-12-05
**What:** Claude users get TaskPlanner from this GitHub repository's marketplace, with documented updates; the plugin meets every directory rule that code can meet.
**Decisions:** No directory listing before a Verified organization: the skills-only package (3.1.13–3.1.14) was reverted to keep one Claude plugin folder, `views/claude/plugin`.
**Outcome:** Directory submission is TASK-100.

---

## TASK-088 — 2026-12-04
**What:** Epic closed: TaskPlanner 3.1 with recurring tasks shipped (phases A–G: TASK-087, 089–094).
**Outcome:** 3.1.0 on VS Code Marketplace, Open VSX and npm, tagged `v3.1.0`; directory listings continue in TASK-099 (Codex, Cursor) and TASK-098 (Claude).

---

## TASK-093 — 2026-12-04
**What:** Docs for recurring tasks on every surface, release 3.1.0 from `bed3a16`, hand checks in Claude, VS Code, Cursor and Codex, then publishing.
**Decisions:** Publish only after checking each host by hand; close with the scope narrowed to what shipped, and move the public directory listings out (TASK-099 for Codex and Cursor, TASK-098 for Claude).
**Outcome:** VS Code Marketplace, Open VSX and npm on 3.1.0; repository marketplaces read `main`; tag `v3.1.0` and its GitHub Release at `bed3a16`.

---

## TASK-094 — 2026-11-26
**What:** 3.1 code-quality pass over `v3.0.12...HEAD`: due-flag and due-count fixes, the new-task state rule moved to core, config/clock/date fixes, `noUncheckedIndexedAccess`, a lint rule against logic in tests, and the VS Code webviews split into page modules.
**Decisions:** No npx analysis tools and no coverage (lint, tsc and reading are enough); one PR per group (#48, #49, #50, stacked); duplication between harnesses stays allowed.
**Outcome:** Tests 515 → 532, lint warnings unchanged at 2 (TASK-096), MCP and mod bundles grew slightly from new behaviour.

---

## TASK-091 — 2026-11-26
**What:** The daily release watch is TASK-095 on the board (`0 8 * * *` UTC) and records each run with `taskplanner_record_run`.
**Decisions:** Runs are recorded in the watch's own worktree and ride the daily README stats PR, so the main checkout stays untouched; `main` reads as due until that PR merges. 08:00 UTC fits the 10:00 local run in winter and summer.
**Outcome:** First scheduled run (2026-11-26) recorded through the tool; PR #46 carries it.

---

## TASK-092 — 2026-11-25
**What:** Closed without code: skipping an unchanged state-file write already shipped in 3.0 (TASK-077, ef92791) with a test that fails when the guard is removed.
**Outcome:** TASK-064 keeps parts 2 and 3; the 3.1 epic lists phase E as already delivered.

---

## TASK-090 — 2026-11-25
**What:** Recurring tasks in every view: due and schedule on cards and tabs (Claude pane, band, MCP board, VS Code), run history in task details, a schedule field in VS Code, and agent instructions and skills for `taskplanner_record_run`.
**Decisions:** Columns and tabs already came from the configured states, and the band never focused a recurring task, so no layout changed. `due` is a required view-model field so the compiler finds every view. The VS Code schedule saves on change, not on each keystroke.
**Outcome:** Panes not checked by eye (tests and the mod kit cover them); docs come with TASK-093.

---

## TASK-089 — 2026-11-25
**What:** MCP tools for recurring tasks: `repeats` on create/update, new `taskplanner_record_run`, `due` filter on list, due/schedule/runs in task output and the board digest.
**Decisions:** `record_run` is annotated as writing but not destructive (it only appends history). Create with `repeats` and no state goes to Recurring, falling back to Backlog on boards without it.
**Outcome:** The smoke test still expected config schema 3 after TASK-087; fixed here and now covers the recurring flow end to end.

---

## TASK-087 — 2026-11-25
**What:** Core for recurring tasks: Recurring state with a one-time config migration (schema 4), `Repeats` / `Last run` fields, a `### Runs` history capped at 7, `isDue`, `TaskStore.recordRun`.
**Decisions:** Hand-written 5-field UTC cron evaluator instead of `cron-parser`, which with Luxon would add 100 KB to a 145 KB extension (+1.7 KB as written). The migration is gated on the schema version, so a removed Recurring state stays removed.
**Outcome:** MCP tools (TASK-089) and views (TASK-090) build on it.

---

## TASK-086 — 2026-11-24
**What:** Product-first README; install and usage details moved to `docs/INSTALL.md` and an extension README for the marketplaces.
**Decisions:** Claude and Cursor are marked "not in the official marketplace yet" with alternatives (repository marketplace; Open VSX extension or manual copy).
**Outcome:** Cursor auto-registration through the extension not re-verified in current Cursor.

---

## TASK-071 — 2026-11-24
**What:** Epic 3.0 closed: phases A–E (TASK-072…076) are done and 3.0 shipped as 3.0.12.
**Outcome:** The announcement continues in TASK-085.

---

## TASK-076 — 2026-11-24
**What:** 3.0.12 is live on the VS Code Marketplace, Open VSX and npm; the Codex directory lists 3.0.18; the Claude plugin installs from `main`. Issue #2 closed.
**Decisions:** Released as 3.0.12, not 3.0.0, so no host sees a downgrade.
**Outcome:** LinkedIn post moved to TASK-085.

---

## TASK-079 — 2026-11-24
**What:** The Claude plugin clears the directory's blocking finding and holds (PR #31, #32).
**Decisions:** Closed while Anthropic reviews; the daily release watch reports the listing, and new findings get a new task.

---

## TASK-084 — 2026-11-24
**What:** README opens with a Claude Desktop GIF, has install steps for every host and a usage table.
**Decisions:** The user drove the recording (computer use can't drive Claude's own window or type into Claude Code in a terminal); the table is generated by `scripts/update-readme-stats.js` and refreshed by the daily release watch in a never-merged PR.
**Outcome:** Terminal variant not recorded; TASK-085 (LinkedIn post) reuses the GIF.

---
