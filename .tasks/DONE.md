# Done

## TASK-098: Claude: ship TaskPlanner versions to Claude users (plugin directory and updates)
**Priority:** P1 | **Tags:** setup, ci
**Updated:** 2026-12-05 16:42

Getting a new version to Claude users doesn't work yet. Two problems seen while releasing 3.1.0 (2026-12-04):

**1. Anthropic's plugin directory refuses the plugin.** The portal's blocking findings (Verified-only: local MCP servers, mods, and `.js`/`.html`) mean an unverified org cannot ship the full plugin. **Approach:** ship a skills-only package from `views/claude/plugin` for the directory, and keep the full plugin (pane, band, MCP server) in `views/claude/full` for the repository marketplace. Restoring the full plugin into the directory after Verified is **TASK-100**.

**2. Installed copies don't update.** Documented in TASK-098 work already on `main`: auto-update is off for repository marketplaces; local clones need `git pull` then reload.

Done when Claude users can get the current version in a documented way, and the directory submission either passes or is replaced by a package that can.

### Plan

Done (PRs #55–#60):
- **Directory findings fixed** that code could fix: the plugin folder holds only what ships, the mod routes every control through `ui.press` / `ui.input` / `ui.select` so no closure captures `$`, and the README answers each disclosure finding. The `pre-review` skill and `validate-claude-plugin.js` (also in CI) keep it that way on every PR.
- **The directory itself needs a Verified organization** for mods, local MCP servers and `.js`/`.html`. A skills-only package (`views/claude/plugin` beside `views/claude/full`, 3.1.13–3.1.14) was tried and reverted: one Claude plugin folder again, `views/claude/plugin`, installed from this GitHub repository's marketplace.
- **Updates documented** in docs/INSTALL.md and the plugin README: turning on auto-update for the repository marketplace, updating by hand, and local-clone installs (`git pull`, `/reload-plugins`, `readFromFolder`).
- **Server and board** bundles halved by dropping zod locales and zod 3 support.
- Submitting to the directory after Verified is TASK-100.

---
## TASK-088: TaskPlanner 3.1 release: recurring tasks
**Priority:** P0 | **Tags:** feature, core, ui, docs | **Epic:** 3.1
**Updated:** 2026-12-04 10:03

Scope for 3.1. Some work never reaches Done. The daily store-status watch (Claude directory, Cursor Marketplace, Codex directory, VS Code Marketplace, Open VSX, npm) runs every day as the `taskplanner-release-watch` scheduled task, and the board doesn't know about it. 3.1 puts that kind of work on the board.

### Decisions
- **Model:** a new built-in **Recurring** state (`RECURRING.md`). Tasks in it never leave it. A config migration adds the state to existing boards, the same way Rejected was added.
- **Schedule:** a cron expression in `**Repeats:**`, evaluated in UTC like every other date on the board. The board shows a task as due when the cron has fired since `**Last run:**`.
- **Run result:** `**Last run:**` plus a `### Runs` section with the last 7 one-line results. Older lines are trimmed automatically.
- TaskPlanner doesn't run anything itself. A scheduler (a Claude scheduled task, cron, CI) does the work and records the run through MCP.
- **Quality gate:** before the release, a code quality pass with the project skill `/code-quality`.

### Phases
- A. TASK-087: core. The state, the fields, `isDue` and `recordRun`. Done (PR #40).
- B. TASK-089: MCP tools, including `taskplanner_record_run`. Done (PR #42).
- C. TASK-090: views (Claude pane and band, MCP-app board, VS Code) and agent instructions. Done (PR #43).
- D. TASK-091: the daily release watch records its runs on the board as TASK-095. Done (PR #45, first run 2026-11-26).
- E. TASK-092: skip the write when nothing changed. Already delivered in 3.0 by TASK-077; closed without code.
- F. TASK-094: code quality pass with `/code-quality`. Done (PRs #48–#51).
- G. TASK-093: docs and release on every store. Done (PR #52; 3.1.0 on VS Code Marketplace, Open VSX and npm on 2026-12-04).

The LinkedIn announcement (TASK-085) follows the release.

---
## TASK-093: 3.1 phase G: docs and release 3.1 on every store
**Priority:** P1 | **Tags:** docs, ci | **Epic:** 3.1
**Updated:** 2026-12-04 10:19

Phase G of TASK-088. Last in the epic, after phases A–F, including the code quality pass (TASK-094).

- **Docs:**
  - Root README "How it works" with a recurring task example.
  - `docs/INSTALL.md` task format and agent workflow.
  - Per-host READMEs and the VS Code Marketplace README.
  - Say plainly that cron runs in UTC and that TaskPlanner doesn't run the schedule itself.
- **Changelog:** a `[3.1.0]` section with the date. Release notes written for users.
- **Gate:** `npm run release:check` green.
- **Publish:** VS Code Marketplace, Open VSX, npm `@smekai/taskplanner`, the Claude plugin (repository marketplace; the directory listing is still under review), Cursor and Codex. Tag `v3.1.x`.
- **Check:** the daily release watch confirms 3.1 is live everywhere.

**Scope narrowed at close (2026-12-04):** this task closes with 3.1.0 live on the VS Code Marketplace, Open VSX and npm, the three repository marketplaces on `main`, and the `v3.1.0` tag. The public directory listings move out: the Codex directory and the Cursor Marketplace to TASK-099, the Claude plugin directory to TASK-098. The all-store check from the release watch is TASK-099's done criterion.

Then TASK-085 (LinkedIn post) can start.

### Plan

- **Docs (PR #52):** root README, `docs/INSTALL.md`, every host README, the VS Code Marketplace page and `mcp/README.md` explain recurring tasks: cron in UTC, a scheduler (not TaskPlanner) starts each run and records it with `taskplanner_record_run`. Codex submission release notes describe 3.1. Review fixes: the `mcp/README.md` task examples had a blank line after the heading, which drops every metadata field; the Codex downgrade case now uses 9.0.0 vs the installed version.
- **Release 3.1.0** from `bed3a16`: `[3.1.0] - 2026-11-27` in CHANGELOG, `release:check` green. Tag `v3.1.0` at `bed3a16` and GitHub Release "TaskPlanner 3.1.0" with the VSIX attached (2026-12-04).
- **Checked by hand before publishing:** Claude (pane, band), VS Code (list, task view with last run and history, kanban), Cursor (editor views; Agents Window after a Cursor update fixed plugin loading), Codex (`codex exec` end to end on a temp board, and plain-language board questions).
- **Published and confirmed:** VS Code Marketplace, Open VSX and npm on 3.1.0; the Claude, Cursor and Codex repository marketplaces read `main`.
- **Moved out, not done here:** Codex directory (3.1.0 submitted, under review) and Cursor Marketplace (never listed) → TASK-099; Claude plugin directory (refused: mods, local MCP and `.js`/`.ts` need a Verified organization) and stale installed copies → TASK-098.
- **Other follow-ups:** explicit `workspace_root` must not fall back to another board (3.1.1), a trusted publishing release workflow, TASK-097 (Cursor Agents Window board).

---
## TASK-094: 3.1 phase F: code quality pass before the release
**Priority:** P1 | **Tags:** refactor, testing | **Epic:** 3.1
**Updated:** 2026-11-26 10:08

Phase F of TASK-088. Starts after phases A–E (TASK-087, TASK-089…092) and before the release (TASK-093, now phase G).

Run the project skill `/code-quality` (`.claude/skills/code-quality/SKILL.md`) over everything since `v3.0.12`. One file holds the standard (the Isotopy standard adapted to this repo) and the pass:
- **Part 1, code:** simplicity first (smallest correct change, replace don't accumulate), then A1–A9: comments are a smell, SOLID and interfaces, fat domain and thin edges, named shapes, strict types, evidence in Markdown, judged by tier. Plus errors and cross-platform.
- **Part 2, tests:** AAAAA, one action per test, no logic in a test body, generators over flag factories, component tests first, the mutation check.
- **Part 3, the pass**, in two phases:
  - **Analyse:**
    - Take a green baseline.
    - Run the measurements and the board invariants.
    - Read the diff and the hotspots against every rule.
    - Run `/code-review` on the release diff.
    - Write a ranked report into this task's `### Plan`, each finding naming its rule.
  - **Improve:** only the groups the user accepts, one finding per commit, behaviour and the public API unchanged. Anything deferred becomes its own Backlog task.

Already seen (2026-11-25):
- **Size and counts:**
  - `taskListPanel.ts` (1609 lines) and `kanbanPanel.ts` (1050) are the largest files (A9).
  - 37 complexity candidates.
  - 128 hard-coded state-name literals (A6). Phase C adds `'Recurring'` to several views.
  - 8 type escapes (A7).
  - `noUncheckedIndexedAccess` is off.
- **Phase A and B code, against the standard:**
  - **A3:** "a new task with `repeats` and no state goes to Recurring" is decided in `mcp/src/server.ts` (TASK-089); it belongs in core.
  - **A1/A8:** the `WHY:` in `configManager.addRecurringState` (version gating) and the search-span `WHY:` in `cron.ts` explain design choices, not local logic, so they move to docs or the Plan.
  - **Tests:** "keeps only the latest MAX_RUNS entries" in `taskStore.test.ts` has a `for` loop in its body, and the new store tests have no Arrange/Act/Assert banners.
- **Tooling:** `scripts/bump-version.js` replaces the old version string everywhere in the built bundles, not just the version field. An example text containing the version ("all stores on 3.0.30") made the committed bundles differ from a clean build and failed CI on PR #42. Bump the version field only, or rebuild after the bump.

**Done looks like:** every "fix before release" finding is fixed. Tests have not shrunk without a reason, bundles have not grown, lint warnings have not increased. Deferred items have task IDs.

### Plan

Done, 2026-11-26. Analysed `v3.0.12...HEAD` with lint, `tsc --noUnusedLocals/--noUnusedParameters`, ESLint complexity rules, a read and `/code-review` (no npx tools, no coverage: the user's call). The user took all three groups, one PR each: #48 (group 1), #49 (group 2), #50 (group 3), stacked in that order.

**Group 1, fix before release (#48):**
- Open VS Code and MCP App views re-check due flags every minute (`watchDueFlags`), so a recurring task turns due when its schedule fires.
- Due counts and `due: true` skip Done and Rejected (`isDueWork` in core).
- A new task's state is a core rule (`stateForNewTask`): repeats without a state go to Recurring, and Recurring without a schedule is refused.
- `bump-version.js` bumps only the version fields in bundles.

**Group 2, worth it now (#49):**
- `filterAndPaginate`/`groupTasks` take a named options object.
- An invalid config `version` is treated as unversioned, so the Recurring migration runs.
- `recordRun` uses one clock; the duplicate detector parses `Updated` as UTC.
- The design `WHY:` moved to `CLAUDE.md`; store tests got phase banners and lost their loop.
- The skill dropped npx tools and coverage.

**Group 3, larger reshapes (#50):**
- Lint rejects `if`/`for`/`while`/`try` in a test body.
- State names are one constant in core (`STATE_NAMES`).
- Date grouping buckets by day, not minute (found during the pass; CHANGELOG line).
- `noUncheckedIndexedAccess` is on in all three tsconfigs.
- `groupTasks`, the section parser, the mod's `register()` and the VS Code setup command are split into named steps.
- VS Code webviews: the panels keep state and messaging; list, detail, kanban pages, the parse-warning banner, escaping and opening a board file are their own modules. `handleMessage` complexity 47 → flat dispatch. The grouping menu is built from `GROUP_BY_VALUES`.

**Against the baseline:** tests 515 → 532 (one deleted: a regex check of panel source that the compiler now holds). Lint warnings 2 → 2. Bundles: `extension.js` −74 B, `mcp-server.js` +753 B, `register.js` +1 410 B, from the new group 1 behaviour and explicit index narrowing.

**Deferred:** TASK-096 (type the mod kit test to clear the last 2 lint warnings).

---
## TASK-091: 3.1 phase D: the daily release watch records its runs on the board
**Priority:** P1 | **Tags:** setup | **Epic:** 3.1
**Updated:** 2026-11-26 09:25

Phase D of TASK-088: dogfooding. Starts after TASK-087 and phase B (the `taskplanner_record_run` tool).

- Create a recurring task "Daily store-status watch" in this repo's Recurring state with `Repeats: 0 8 * * *` (UTC). The scheduled task runs at `0 10 * * *` local time: 09:00 UTC in winter (UTC+1) and 08:00 UTC in summer (UTC+2). A UTC schedule of 08:00 fires at or before the run all year, so a finished check is never shown as due.
- Where the run is recorded (decided 2026-11-25): in the watch's own worktree `C:\Development\smekai\taskplanner-readme-stats`, committed to the daily "README stats" PR. The main checkout and the user's branches stay untouched, and board changes still go through a PR. Accepted cost: `main` shows the watch as due until that PR is merged, and only runs from merged PRs stay in `main`'s history (`history.jsonl` keeps every run).
- Change the `taskplanner-release-watch` scheduled task prompt (`~/.claude/scheduled-tasks/taskplanner-release-watch/SKILL.md`, outside the repo) to record the run with `taskplanner_record_run` and a one-line result, with a by-hand fallback.
- After a few days, check that the board shows the watch as not due after each run and as due when a run is missed.

### Plan

Done:
- **Board (PR #45):** TASK-095 "Daily store-status watch" is in Recurring with `Repeats: 0 8 * * *` UTC. The 10:00 local watch runs at 09:00 UTC in winter and 08:00 in summer, at or after the fire all year.
- **Scheduled prompt** (`~/.claude/scheduled-tasks/taskplanner-release-watch/SKILL.md`, step 5):
  - after the README stats script, record the run with `taskplanner_record_run` for TASK-095 in the stats worktree `taskplanner-readme-stats`, with a by-hand fallback;
  - commit `.tasks/RECURRING.md` with the README;
  - PR title "README stats and release-watch run";
  - the run is recorded even when the README marker is missing.

  The report now has a line on how the run was recorded, and the main checkout is still never touched.
- **Verified by the scheduled run of 2026-11-26 09:07 UTC:**
  - the run was recorded through the tool, not by hand;
  - TASK-095 is not due in the stats worktree;
  - PR #46 "README stats and release-watch run" carries `Last run: 2026-11-26 09:08` and the first Runs line.

  No extra manual run was needed.
- **Found on the way:** the user's Claude runs the TaskPlanner plugin from this repo folder (directory marketplace `refined-taskplanner`), so the watch's MCP server is whatever the main checkout has checked out.
- **Still to watch:** over the next days, TASK-095 should read as due on `main` until a stats PR is merged, and as not due in the stats worktree after each run.

---
## TASK-092: 3.1 phase E: skip writing a state file when nothing changed
**Priority:** P1 | **Tags:** core | **Epic:** 3.1
**Updated:** 2026-11-25 20:05

Phase E of TASK-088. This is part 1 of TASK-064, split out; parts 2 and 3 (append, cut-and-append) stay in TASK-064. Independent of the other phases.

`serializeBoard` always returns a string and `commitWrites` always writes it, even when the result is byte-identical to what is on disk. Compare first and skip the write and rename when they match. That removes a write from every no-op: `updateTask` with identical values, a reorder that lands on the same index, `archiveCompleted` with nothing old enough. It matters more once a daily `record_run` touches the board.

- Change in `FileStore.prepareState` / `commitWrites`.
- Tests: an unchanged write leaves the file's mtime untouched, and the `roundTrip.test.ts` byte identity still passes.
- Changelog entry.

### Plan

Done, with no code change: TASK-077 (commit ef92791, the 3.0 review fixes) already delivered this.
- `FileStore.prepareState` marks a write `isUnchanged` when the serialized content equals the file, and `commitWrites` skips it.
- `test/core/fileStore.test.ts` covers it: an unchanged write leaves the mtime and bytes alone, a changed task is still written, a missing file is still created. Removing the guard turns the first test red (checked 2026-11-25).
- The other write paths write nothing unchanged:
  - the config is saved only on migration or a new ID;
  - the work log and archive are written only when entries move;
  - `updateTask` returns early without changes.
- CHANGELOG already has it under TASK-077, so no new line.
- TASK-092 was split from TASK-064's description, which predated ef92791.

---
## TASK-090: 3.1 phase C: show recurring tasks in every view
**Priority:** P0 | **Tags:** feature, ui | **Epic:** 3.1
**Updated:** 2026-11-25 18:12

Phase C of TASK-088. Starts after TASK-087 (core). It can run alongside phase B.

- **Shared:** `TaskViewItem` (`src/core/model/messages.ts`, `taskToViewItem`) gains `repeats`, `lastRun` and `due`.
- **Claude pane and band** (`views/claude/mod/src/boardModel.ts`, `boardReader.ts`, `paneView.ts`):
  - A Recurring tab with a due badge on each card and in the tab count.
  - The band never picks a recurring task as "next". It may show "N due" separately.
  - Rebuild `views/claude/hooks/register.js`.
- **MCP-app board** (`views/mcp-app/board/board.ts`, `viewOptions.ts`): a Recurring column with a due badge.
- **VS Code:**
  - Kanban (`kanbanPanel.ts` `buildHtml`) shows Recurring as its own column rather than a generic custom state.
  - The task list detail form edits `Repeats` and shows `Last run` and Runs.
- **Agent instructions:** `views/vscode/src/ai/aiInstructions.ts` and the per-host skills (Claude, Cursor, Codex) gain the Recurring state and the rule "record a run, never move it to Done".

Check visually in the Claude pane. Changelog entry.

### Plan

Done:
- **Unchanged, already in place:**
  - Every view draws columns and tabs from `config.states`, so Recurring (TASK-087 migration) needed no layout work.
  - The band's focus order (In Progress → Next → Backlog) never picks a recurring task.
- **Core:**
  - `TaskViewItem` gains `repeats`, `lastRun` and a required `due` (from `isDue` in `taskToViewItem`). The compiler pointed at every fixture that builds one.
  - `filterAndPaginate` and `groupTasks` take an optional `now`.
- **Claude pane and band:**
  - A due chip, or `🔁 schedule UTC`, on cards; "due" in terminal rows.
  - Tab label "Recurring 2 · 1 due".
  - Task detail shows Repeats (UTC), Last run and the Runs history.
  - Start on a recurring task asks for a run plus `taskplanner_record_run`, never Done.
  - The band adds "· N recurring due". With no other work it shows "Recurring · N due" with a Board button.
  - Due counts come from every parsed task, before the 50-card limit (`snapshot.dueCounts`).
  - Time comes from `$.clock.now()`. A once-a-minute schedule check runs for the whole session, pane open or closed, and the open pane's poll calls it too. When a schedule has fired since the last build, it rebuilds from the files already read (`scheduleFiredSince`).
- **MCP App board:** a `due` / `🔁 schedule` badge on cards. The drawer already got the schedule and history from `taskplanner_get`.
- **VS Code:**
  - Kanban and list cards show `🔁 schedule · due`.
  - The task view has a Repeats (cron, UTC) field, sent on its own when the field commits (never inside another field's autosave) and checked with core `isValidCron` (a warning on invalid input), plus a read-only Last run and Runs list.
  - Values inlined into webview scripts go through `scriptJson`, which escapes `<`, so board text cannot end the `<script>`. Title, description and filters had the same exposure.
- **Agent instructions and skills:**
  - `aiInstructions.ts`: `taskplanner_record_run` and schedule rows, plus a "Recurring tasks" section with the markdown fallback.
  - The `taskplanner` skill in all three hosts covers the same.
  - `initialize-taskplanner` now asks for schema 4 and six states; it was still at schema 2 and five states.
  - The Codex submission expects six state files.
  - This repo's managed blocks were regenerated, and its config migrated to Recurring and schema 4.
- **Review on PR #43:**
  - **Round 1:** a stale due flag while polling, a band for recurring-only boards, the schedule inside other fields' autosave, raw text in inline scripts.
  - **Round 2:** the band with the pane closed, due counts past the card limit.
- **Tests:**
  - 514 pass; `release:check` green including the mod kit and the plugin validators.
  - The mod kit tests start `mock.clock` at a fixed time and advance it past the next fire with the pane closed.
  - Each new test fails without its change.
- **Not checked by eye:** the Claude pane, the MCP board and the VS Code webviews. `docs/INSTALL.md` still shows five state files; that's TASK-093.

---
## TASK-089: 3.1 phase B: MCP tools for recurring tasks
**Priority:** P0 | **Tags:** feature, core | **Epic:** 3.1
**Updated:** 2026-11-25 14:34

Phase B of TASK-088. Starts after TASK-087 (core).

- `taskplanner_create` and `taskplanner_update` accept `repeats`. Reject an invalid cron expression with a clear error.
- New tool `taskplanner_record_run(task_id, result)` that calls `recordRun`. It is the only way a scheduler writes back.
- `formatTask` shows `Repeats`, `Last run` and due/overdue.
- `taskplanner_list` can filter for due recurring tasks.
- The MCP smoke test covers create recurring → due → record_run → not due.

Files: `mcp/src/server.ts`, `scripts/smoke-test-mcp-server.js`. Changelog entry.

### Plan

Done:
- **Create and update** (`mcp/src/server.ts`) take `repeats`, checked with `isValidCron`.
  - An invalid schedule returns `isError` with the expected format.
  - An empty string on update clears the schedule but keeps `Last run` and the history.
  - A create with `repeats` and no state goes to Recurring, falling back to Backlog on boards without it.
- **`taskplanner_record_run(task_id, result?)`** wraps `TaskStore.recordRun`. It is annotated as writing but not destructive. It refuses an unknown task or one without a schedule, and tells the caller how to fix it.
- **Output:**
  - `formatTask` shows `Repeats … UTC (due)`, `Last run` and the Runs list.
  - `structuredTask` gets `due`.
  - `taskplanner_list` takes `due: true`.
  - The board digest in core marks recurring tasks (`🔁 0 7 * * * UTC, due`).
- **Parser:** a hand-edited `**Repeats:**` that is not cron becomes a parse warning on its line, so the board diagnostics show it instead of the task silently never being due.
- **Smoke test:**
  - Covers 8 tools and the `record_run` annotations.
  - A recurring flow on a 3.0 board: migrated state, an invalid schedule refused, due → record_run → not due, the due filter, record_run refused on a one-off task, clearing and restoring the schedule with the history intact.
  - Fixed: it still expected config schema 3 after TASK-087.
- **Docs:** the `mcp/README.md` tool table and the Codex README tool list. Agent instructions and skills come in TASK-090.
- **Review on PR #42:**
  - **History after clearing the schedule:** `### Runs` is now run history when the task has `Repeats` or `Last run`, so a paused task keeps its history and can be scheduled again. History with neither line is refused on write.
  - **CI clean-build check:** the `record_run` example text contained the version, which `bump-version.js` rewrote inside the bundles only. The example no longer contains a version; the script itself is listed in TASK-094.
- **Self-review against `/code-quality`:**
  - The invalid-schedule warning above.
  - The digest test was split into two single-action tests.
  - A redundant guard in the due filter was removed.
  - Left for TASK-094: the default state for a recurring create is decided in the MCP handler (A3). Moving it needs `freshStore` reworked, because the targeted create deliberately avoids reading other states.
- **Checks:** the full gate and the packed smoke test pass.

---
## TASK-087: 3.1 phase A: recurring tasks in core
**Priority:** P0 | **Tags:** feature, core | **Epic:** 3.1
**Updated:** 2026-11-25 12:07

Phase A of TASK-088. Some work never moves to Done. For example, the daily store-status watch runs every day and today lives outside the board as a scheduled task. This phase gives `src/core/` everything the later phases need.

- **State:** `DEFAULT_STATES` (`src/core/model/state.ts`) gains `Recurring` / `RECURRING.md`. A config migration appends it to existing boards (precedent: `addRejectedState` in `configManager.ts`, plus a schema version bump). The migration leaves custom state lists alone apart from appending.
- **Fields:** `repeats?` (cron expression, UTC) and `lastRun?` (`YYYY-MM-DD HH:MM`) on `Task`, as `**Repeats:**` and `**Last run:**`. They go through the grammar, `taskSection.ts`, `taskSerializer.ts` and `sameTask`, the same path as `waitingUntil` in TASK-052.
- **Runs:** a `### Runs` section is parsed and serialized like `### Plan`, newest first, kept to the last 7 lines.
- **Due:** `isDue(repeats, lastRun, now)` in `src/core/util/time.ts` is true when the most recent cron fire time is after `lastRun`. Use `cron-parser` if `dist/extension.js` growth is acceptable (it pulls in Luxon, which TASK-059 wants anyway). Otherwise write a small 5-field evaluator. Measure before deciding and record the choice.
- **Store:** `recordRun(id, result)` stamps `lastRun` and prepends a line to Runs.
- **Special-cased names:** check `DEFERRED_STATE_NAMES`, `COLLAPSED_STATES` and the Done lookup so that Recurring behaves as an active state.

Tests: parser, round trip (byte identity, plus `Repeats` and `Last run` as reserved attribute names), config migration, `isDue`, `recordRun`. Changelog entry.

### Plan

Done:
- **Recurring state:** `Recurring` / `RECURRING.md` is in `DEFAULT_STATES`. Config schema 4 (`addRecurringState`) appends it once, gated on the version, so a removed state stays removed. It is not added when any state already uses the name or the file name in any case (`recurring.md` is the same file on Windows and macOS). A config without a `version` counts as unversioned; an empty or unreadable one does not, so loading it is never rewritten.
- **Fields:** `repeats`, `lastRun` and `runs` on `Task`, as `**Repeats:**`, `**Last run:**` and `### Runs` after Plan. They are reserved attribute names. `### Runs` is run history only in a task with `Repeats`; elsewhere it stays ordinary Markdown, so older boards keep their text. A recurring task's description or plan holding the heading is refused on write.
- **Cron:** `src/core/util/cron.ts` is a hand-written 5-field UTC evaluator: lists, ranges, steps, month and weekday names, `@daily`-style macros, cron's OR rule for the two day fields. It exports `parseCron`, `isValidCron`, `previousFire` and `isDue`. `cron-parser` with Luxon measured 100 KB minified / 31 KB gzipped; the hand-written version adds 1.7 KB to the extension.
- **Store:** `TaskStore.recordRun(id, result, now)` stamps `lastRun`, prepends `YYYY-MM-DD HH:MM — result` and keeps `MAX_RUNS` = 7. It throws for a task without `repeats`.
- **Tests:** 486 pass. Added `cron.test.ts`, recurring round trips, the migration cases (including the case-insensitive collision), `recordRun`, and `### Runs` in non-recurring tasks.
- **Review on PR #40:** two compatibility fixes, the non-recurring `### Runs` and the case-insensitive collision.

---
## TASK-071: TaskPlanner 3.0 release
**Priority:** P1 | **Tags:** feature, ui, docs, ci | **Epic:** 3.0
**Updated:** 2026-11-24 09:56

Scope for the 3.0 release. To be broken into subtasks when work starts.

### 0. First-run experience
- Show the board even when nothing is In Progress — fall back to Next (the next task to pick) instead of showing nothing.
- Initialize the board on first use (first task added / first open), so a freshly installed plugin visibly does something instead of staying silent.

### 1. Display surfaces
- Inventory every way the plugin shows the board today (VS Code/Cursor extension views, Claude Code mod pane and band, `/taskplanner:board` skill, MCP `taskplanner_board` / `board_visual` / `board_data`, Codex, etc.).
- Decide which to keep and which to drop.
- Consider collecting usage statistics (opt-in telemetry or another signal) to base that decision on data.

### 2. MCP surface
- Remove MCP tools/commands that are not used (e.g. check whether `taskplanner_board`, `taskplanner_board_visual`, `taskplanner_board_data` all earn their place).

### 3. Known defects
- Fix all known bugs and rough edges before release.

### 4. Documentation
- Update every README and other docs (root, `packages/mcp-server/`, `plugins/taskplanner/`, marketplace listings, CONTRIBUTING, CHANGELOG).

### 5. Release and announcement
- Release on all platforms: VS Code Marketplace, Open VSX, npm (`@smekai/taskplanner`), Claude Code plugin marketplace, Cursor, Codex.
- Announcement on LinkedIn.
- Possibly start the smek.ai site and publish updates there in a minimalist form.

### Plan

Done: 3.0 shipped as 3.0.12 (tag `v3.0.12`). Phases:
- A. TASK-072: the band falls back In Progress → Next → Backlog and offers Set up when there is no board (PR #19).
- B. TASK-073: every view stays; one folder per harness on a domain-only core; no telemetry (PR #22, #24).
- C. TASK-074: `taskplanner_board_data` removed; 7 tools remain.
- D. TASK-075: known defects fixed (PR #23).
- E. TASK-076: docs, release on every platform. The announcement continues in TASK-085.

---
## TASK-076: Ship 3.0 on every platform and announce it
**Priority:** P2 | **Tags:** docs, ci | **Epic:** 3.0
**Updated:** 2026-11-24 09:56

Phase E of TASK-071. Last in the epic.

- Update READMEs (root, `packages/mcp-server/`, `plugins/taskplanner/`), CONTRIBUTING and marketplace listings.
- ~~Set 3.0.0~~: done in PR #21. Before publishing, add the `[3.0.0]` CHANGELOG section with the date, and get `npm run release:check` green.
- Publish to the VS Code Marketplace, Open VSX, npm `@smekai/taskplanner`, the Claude Code marketplace, Cursor and Codex.
- **Open VSX is behind:** it still serves 2.4.4 (checked 2026-10-30), and it is the largest audience (4268 downloads, mostly Cursor). Check why 2.5.x did not reach it. Consider publishing there even before 3.0.
- Announce on LinkedIn; decide whether smek.ai starts as a minimal updates page.

### Plan

Done:
- Released 3.0.12 (not 3.0.0: plugins on `main` already reported 3.0.11), tagged `v3.0.12`. Live on the VS Code Marketplace, Open VSX and npm `@smekai/taskplanner`; the Codex directory lists TaskPlanner 3.0.18; the Claude plugin installs from `main`.
- The extension and the Codex plugin are called TaskPlanner again; the Codex listing fits OpenAI's limits.
- READMEs refreshed in TASK-084 (Claude GIF, install steps per host, usage table).
- Issue #2 (update the Codex plugin) closed.
- Moved out: the LinkedIn announcement is TASK-085; the Claude directory listing is tracked by the daily release watch (TASK-079).

---
## TASK-079: Claude plugin passes the Anthropic directory checks
**Priority:** P1 | **Tags:** feature, docs, ui | **Epic:** 3.0
**Updated:** 2026-11-24 09:56

List TaskPlanner in Anthropic's public plugin directory (claude.ai/directory/manage, repo `smekai/taskplanner`, folder `views/claude`).

The first validation reported 1 blocking finding, 11 policy holds and 3 warnings:
- **Blocking:** the mod's `tool.check` hook answers `allow` for the pane's own writes, and a mod must leave the decision to the user.
- **Holds:** the mod calls tools itself, submits prompts, reads tool calls, and reads environment paths. The MCP server bundle cannot be inspected. The author name "refined" looks like the publisher "Refine".
- **Warnings:** no icon, and `npx` mentioned in the docs.

Constraint: Cursor, Codex, VS Code/Open VSX and npm stay untouched; changes stay inside `views/claude/`.

### Plan

Done:
- PR #31: the mod no longer answers `tool.check`, so the user's permission rules decide pane writes; the README gives the `permissions.allow` rule (without one, Claude Code asks on every write, anthropics/claude-code#105938). `isOwnPlugin` accepts any marketplace; listing icon added; author is `smekai`.
- PR #32: the SDK's ajv provider is stubbed out of the server bundle (no `new Function`, ajv URL or fast-uri table), with a guard; the README has a hooks table and a note on third-party code in the bundles.
- Changes stayed inside `views/claude/` plus docs and version markers.
- Listing in Anthropic's directory is up to their review; the daily `taskplanner-release-watch` reports when it appears. New findings get a new task.

---
## TASK-086: README sells the product; install details move to docs/INSTALL.md
**Priority:** P0 | **Tags:** docs
**Updated:** 2026-11-24 10:10

The root README should hook a visitor: what TaskPlanner is, the GIF, why it helps, how it works and where it runs. Install and usage steps for every host (Claude, Codex, Cursor, VS Code, local MCP) move to `docs/INSTALL.md`; the extension gets its own Marketplace README.

Say plainly that neither the Claude plugin (Anthropic's directory) nor the Cursor plugin (Cursor Marketplace) can be installed from the official marketplace yet, and give the working alternative for each.

### Plan

Done:
- Root README is a product page: pitch and GIF, Why, How it works with a task example, a "Works with" table that says Claude (Anthropic's directory) and Cursor (Cursor Marketplace) aren't installable from the official marketplace yet, the usage table, short Contributing/License.
- `docs/INSTALL.md` holds every host's steps: Claude repository marketplace, Cursor via the Open VSX extension or a manual copy of `views/cursor`, Codex, VS Code, any MCP host (with `TASKPLANNER_WORKSPACE_ROOT`), plus first steps, task format and agent workflow.
- `views/vscode/README.md` is the Marketplace page (views, setup menu, settings) with absolute URLs; `scripts/package-vsix.js` passes it as `readmePath` (forward slashes; vsce matches packaged paths), and `.vscodeignore` re-includes it and drops the root README to avoid a case clash.
- Stats table's Claude row links to `docs/INSTALL.md`; Claude and Cursor READMEs say the same about marketplaces.
- Not verified: that the Open VSX extension registers the plugin in current Cursor.

---
## TASK-084: README: Claude demo animation, install steps per host, daily stats PR
**Priority:** P0 | **Tags:** docs, ci
**Updated:** 2026-11-24 09:10

The root README still opens with a static VS Code screenshot, while the main experience is now the Claude plugin (board pane and band).

- Record an animation of TaskPlanner working in Claude, on this repository itself, two ways: the Desktop Code tab (driven by computer use) and Claude Code in a terminal. Compare them and use the better one as the README hero.
- Add an Install section with steps for Claude Code / Desktop (repo marketplace, not yet in the official directory), Codex, Cursor, VS Code and npm/MCP.
- Refresh the rest of the README for 3.x.
- Add a marked stats block (version per store, downloads/installs, stars). The daily `taskplanner-release-watch` job keeps an open PR (`feature/readme-stats`) with fresh numbers and never merges or publishes it.

### Plan

Done:
- README hero is `resources/screenshots/claude-board.gif` (Desktop Code tab, 35 s, 0.8 MB), recorded on this repo's own board; the VS Code screenshot moved to the extension section. The GIF stays out of the VSIX.
- Recording: computer use can't drive Claude's own Desktop window, and in Windows Terminal it can't type into Claude Code, so the user drove and a PowerShell screen recorder captured frames that ImageMagick assembled. Only the Desktop variant was recorded.
- New Install section for Claude Code and Desktop (repository marketplace, not yet in the official directory), Codex, Cursor, VS Code and any MCP host. Commands checked against `claude plugin` and `codex plugin` help.
- Usage table between `README-STATS` markers, written by `scripts/update-readme-stats.js` (`npm run readme:stats`) from the release watch's `history.jsonl`; tested in `test/scripts/`.
- The daily `taskplanner-release-watch` job (outside the repo) now rebuilds `feature/readme-stats` from origin/main in its own worktree, refreshes the table and keeps one PR open; it never merges. It starts working once this PR is on main.

---
