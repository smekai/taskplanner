# Work log — 2026

## TASK-058 — 2026-08-28
**What:** Fixed the four PR #8 review findings, unified task and work-log archiving onto one
year-based naming scheme, and made the no-comment rule a build gate.
**Decisions:** Archive appends write to the raw file rather than reparsing it — the reviewer's
alternative (refuse when parse warnings exist) would block on files a human legitimately hand-edited.
Dedupe by task ID makes an interrupted run heal on retry, which is cheaper than a real two-file
transaction and covers the reported failure. Kept the archive scan in `getMaxTaskIdNumber` against
the review: it is the repair path for a stale `nextId`, so omitting archived IDs would make the
repair reissue them.
**Outcome:** 119 comments removed from 24 production files, zero remaining; `npm run lint` now fails
on any new one. 194 tests, the four new ones mutation-checked.

---

## TASK-057 — 2026-08-27
**What:** Cut the config decoder scaffolding and collapsed date handling to one parser and two
formatters; wrote the "comments are a smell" rule into this repo's agent instructions.
**Decisions:** Plain type guards over zod — 11 flat fields do not need a schema library, and it keeps
zod out of the extension bundle. Native `Date` over moment (maintenance mode) or Day.js: standardizing
on UTC removed the timezone arithmetic a date library exists to solve, leaving strict parsing as the
only real win, which is six lines. The rule stays out of `aiInstructions.ts` so TaskPlanner does not
impose a code style on its users.
**Outcome:** Three files 509 → 380 lines, 90 → 14 comment lines, no dependency added, both bundles
slightly smaller. `isWaiting` now takes a `Date` — a public API change, noted in the changelog.

---

## TASK-053 — 2026-08-27
**What:** Completed tasks older than `archiveDoneAfterDays` move out of `DONE.md` into dated files
under `.tasks/archive/`, keeping the board file bounded.
**Decisions:** Off by default — an upgrade must not reshuffle a board nobody asked it to touch.
Undated tasks are archived into their own bucket rather than given an invented date. Runs after a
move into Done, not on activation: opening a project should not rewrite task files.
**Outcome:** 174 tests. The real hazard was ID reuse — `getMaxTaskIdNumber` walked configured states
only; it now scans the archive raw, and removing that scan fails the regression test. On this
repository's real board: 1055 lines to 629, no ID reuse, second run a no-op.

---

## TASK-052 — 2026-08-27
**What:** Tasks can carry `**Waiting until:** YYYY-MM-DD`, and the tools mark work that cannot start
yet so an agent following the workflow does not pick it.
**Decisions:** A field, not a `Blocked` state — a state would reshape every existing board. Derived
a `waiting` boolean in the MCP output rather than leaving clients to compare dates, so the field
means something instead of only being stored, which is where `epic` went wrong.
**Outcome:** 162 tests. `flushTask()` builds tasks field by field, so the parser branch alone
silently dropped the value — the round-trip test caught it.

---

## TASK-056 — 2026-08-27
**What:** This repository now has a `.mcp.json`, so its own agents can use the TaskPlanner tools
instead of hand-editing the board.
**Decisions:** Written by the shipped `writeMcpServerConfig()` rather than by hand — the file
doubles as proof that 2.2.0 works against the published package.
**Outcome:** Launching what the file specifies pulls 2.2.0 from npm and answers taskplanner_board
against the real board. Confirmed npx resolves the bin despite the name mismatch.

---

## TASK-036 — 2026-08-27
**What:** `config.json` is validated on load — malformed `states` are repaired or replaced, bad
JSON falls back to defaults, and nothing throws.
**Decisions:** Core reports diagnostics rather than logging them, so it stays VS Code-free; the
extension uses the output channel and the MCP server stderr. Degrading loudly beats degrading
silently, so a warning is shown rather than only logged.
**Outcome:** 157 tests. Fixes MCP tool calls too, not just the UI — freshStore calls load(), so a
broken config used to fail every call opaquely.

---

## TASK-054 — 2026-08-27
**What:** Initialize can now write a repository `.mcp.json` so hosts outside Cursor reach the
TaskPlanner tools, after asking once and remembering the answer.
**Decisions:** `npx` rather than a resolved path, because the file is committed and shared — an
install-specific path would break for every other clone. Asked rather than written silently: unlike
AGENTS.md, this file tells an agent what to execute. Merges instead of overwriting, and refuses a
file it cannot parse.
**Outcome:** 143 tests. This repo gets no .mcp.json until the npm package is published.

---

## TASK-051 — 2026-08-27
**What:** `epic` is now settable through `taskplanner_create`/`taskplanner_update` and usable as a
grouping in the sidebar, so the field stops being write-only.
**Decisions:** Followed the `assignee` precedent exactly rather than inventing a shape — same switch
case, same "No epic" fallback bucket. Also surfaced Epic in the MCP text output, which had omitted
it even when set.
**Outcome:** 138 tests, plus an end-to-end check against a real server confirming epic survives a
move and reaches the markdown.

---

## TASK-050 — 2026-08-27
**What:** Removed `sortBy` from .tasks/config.json, with a v3 migration that strips it from
existing files.
**Decisions:** Deleted rather than documented — checking during planning showed the field was never
read at all, so documenting it would have preserved a lie. Kept a line in the generated instructions
saying file order is meaningless, because `insertPosition` still sits in the same file.
**Outcome:** 136 tests. The VS Code setting taskplanner.sortBy is untouched and remains the real one.

---

## TASK-049 — 2026-08-27
**What:** Generated instructions no longer demand a `### Plan` when `aiPlanRequired` is false.
**Decisions:** Dropped the checklist bullet outright rather than rewording it — the generator knows
the answer, so emitting a conditional that sends the reader to a config file was the actual bug.
**Outcome:** 135 tests. Regeneration of this repo's own instruction files is deferred to the end of
the 2.2.0 batch so it happens once.

---

## TASK-055 — 2026-08-27
**What:** Removed a tracked 814 kB sourcemap that was four months stale and referenced by nothing,
and stopped production builds from leaving orphaned maps behind.
**Decisions:** Only the maps are ignored — the bundle beside them stays tracked, because the repo
tree is how Codex and the Cursor Marketplace install the plugin. Fixed the mechanism (dev builds
emit maps, production builds did not clean them) rather than only deleting the file.
**Outcome:** The packaged VSIX went from one .map file to zero; dist/extension.js.map was leaking
the same way and is fixed too. Filed retroactively, after the work.

---

## TASK-048 — 2026-08-27
**What:** Generated agent instructions now name the six TaskPlanner MCP tools and prefer them over
editing the task markdown by hand, which they previously prescribed.
**Decisions:** Hand-editing stays documented as the fallback rather than removed — the files are
human-editable by design, and not every host exposes the tools. Split the wiring half (nothing
writes an .mcp.json outside Cursor) into TASK-054 rather than widening this one.
**Outcome:** 133 tests; regenerated this repo's own CLAUDE.md/AGENTS.md/.cursorrules from the new
template. Fixed a pre-existing missing blank line before ### Work Log found while regenerating.

---

## TASK-047 — 2026-08-26
**What:** Added a library entry point to `@smekai/taskplanner`, so consumers can call `parseTasks`/`TaskStore` directly instead of spawning the MCP server to read markdown.
**Decisions:** Re-pointed `.` from the server to the library while nothing is published — the server bundle self-starts on import, which is backwards for a package entry, and the specifier could not be changed after the first publish. Server moved to `./mcp-server`. Shipped `.d.ts` via a declaration-only tsconfig, since an untyped library entry is half a deliverable.
**Outcome:** `release:check` passes; the smoke test now also requires the library from a fresh install and parses the board the MCP tools just edited. ESM named imports verified explicitly.

---

## TASK-046 — 2026-08-26
**What:** Published the MCP server as its own npm package, `@smekai/taskplanner` (`packages/mcp-server/`), so hosts outside an editor install can resolve it as a dependency.
**Decisions:** Build once and copy — esbuild still writes `plugins/taskplanner/dist/mcp-server.js` and the package ships those exact bytes, with `validate-versions` failing on any divergence, so there is still one board parser. Output stays CJS because the bundle reads its board HTML through `__dirname`. Kept a `bin` for `npx` but documented that programmatic consumers must spawn `process.execPath` + `require.resolve`, since a bin name is a `.cmd` shim on Windows.
**Outcome:** `npm run release:check` passes on Windows; the smoke test now packs, installs into an empty temp dir, and exercises both workspace-root paths plus the `**Assignee:**` round-trip. macOS/Linux untested. npm name `taskplanner` was taken, and the `@refined` npm org must be created before the first publish.

---

## TASK-045 — 2026-07-27
**What:** Labeled read-only task ID at the top of the edit detail view.
**Outcome:** Removed redundant footer ID; ID shown above Title with `.detail-readonly` styling.

---

## TASK-044 — 2026-07-27
**What:** Tag filter in sidebar list plus core `TaskFilter.tag` support.
**Outcome:** Tag popup in filter bar; text search also matches tags; unit tests added.

---

## TASK-043 — 2026-07-27
**What:** Stable list sorting by priority then ID within each group.
**Outcome:** Priority and name sorts now tie-break by task ID ascending; tests added.

---

## TASK-042 — 2026-07-23
**What:** Restored a plan-first, approval-gated “Implement with AI” workflow across providers.
**Decisions:** Used Codex `/plan`, enabled Cursor's best-effort Plan automation by default, and retained `aiPlanRequired: false` as the direct-execution escape hatch.
**Outcome:** All 126 tests, lint, production build, and formatting checks pass.

---

## TASK-041 — 2026-07-23
**What:** Restored the checkmark Activity Bar selector while preserving the branded marketplace logo.
**Decisions:** Reused the historical monochrome SVG and added a manifest regression test to keep the two icon roles separate.
**Outcome:** All 123 tests, lint, and the production build pass.

---

## TASK-040 — 2026-07-21
**What:** Relicensed TaskPlanner to MIT and added version-aware managed-project synchronization, initialization/update skills, and the public Codex skills-only release kit.
**Decisions:** Kept schema and product versions separate, made attribution voluntary, preferred MCP with direct-file fallback, and blocked managed-file downgrades.
**Outcome:** Audit, 122 tests, lint, build, validators, MCP smoke, skills packaging, and VSIX packaging pass for 2.0.0.

---

## TASK-039 — 2026-07-21
**What:** Fixed Codex MCP workspace resolution by passing the active repository root explicitly through every tool and visual-board call.
**Decisions:** Kept MCP roots and environment discovery as compatible fallbacks; explicit per-call roots avoid shared mutable server state.
**Outcome:** Release checks pass, and plugin `1.9.0+codex.20260721131442` was reinstalled and smoke-tested from the Codex cache.

---

## TASK-038 — 2026-07-20
**What:** Added an installable shared Cursor/Codex plugin with Codex skills, MCP tools, `AGENTS.md` sync, and Codex task launching.
**Decisions:** Kept the MCP board experimental with structured/text fallback; deferred a standalone web dashboard.
**Outcome:** Release checks pass with 104 tests plus Cursor, Codex, and MCP validation; plugin 1.7.5 is installed and enabled locally.

---

## TASK-037 — 2026-07-15
**What:** Repo-level work log convention at `.tasks/WORK_LOG.md` for top-level decisions and outcomes after each task.
**Decisions:** Convention-only v1 (no MCP/parser); conditional on file existing; seed on project init via `DEFAULT_WORK_LOG_CONTENT`.
**Outcome:** AI instructions, skills, and init flow updated; 101 tests passing.

---

## TASK-032 — 2026-04-01
**What:** AI workflow onboarding — activation prompt when marker blocks missing; stronger generated instructions with mandatory checklist.
**Decisions:** Phase 1 only — defer versioned post-update nudge and MCP tooling.
**Outcome:** Dismissible per-workspace prompt; `contentHasTaskPlannerMarkers` + Vitest; plan guidance in `aiInstructions.ts`.

---

## TASK-033 — 2026-04-22
**What:** Shipped interactive TaskPlanner board inline in Cursor agent chats via MCP Apps.
**Decisions:** Plain `registerTool`/`registerResource` over ext-apps server helpers (CJS/ESM friction); deferred inline edit and real-time updates.
**Outcome:** Drag-to-move and click-for-details working; sidebar placement blocked on Cursor panel API.

---

## TASK-035 — 2026-04-23
**What:** Local Cursor plugin verification and marketplace submission prep for the MCP board.
**Decisions:** Document sideload via symlink + `installed_plugins.json`; bump plugin to 1.1.0; commit build artifacts for `mcp.json` runtime.
**Outcome:** Reviewer checklist and artifact policy documented; manual Cursor UI verification steps captured.

---

## TASK-068 — 2026-09-22
**What:** Fixed `npm run package`, which failed with ENOENT because `clean-dist.js` deleted the whole root `dist/` from `vscode:prepublish`, including the `dist/vscode/` destination vsce was about to write to.
**Decisions:** Kept the clean for `packages/mcp-server/dist` (stale declarations there do get published) and spared the packaged-artifact folders `dist/vscode/` and `dist/codex/`; `.vscodeignore` already keeps them out of the VSIX.
**Outcome:** VSIX and Codex ZIP survive a rebuild, stale `.d.ts` still cleared, `release:check` green. Follow-up: `release:check` does not run `npm run package`, so this class of break stays invisible to the gate.

---

## TASK-066 - 2026-09-21
**What:** Cleared `npm audit` before publishing 2.4.x - `js-yaml` 4.3.2 (dev-only) and `qs` 6.16.0 in the lockfile.
**Decisions:** Plain `npm audit fix`; no `overrides` entry needed since both parents accept the patched ranges.
**Outcome:** 0 vulnerabilities; `npm run release:check` green, including the published-package smoke test.

---

## TASK-065 — 2026-09-21
**What:** Big cleanup for 2.4.0 — archived old Done/Work Log, compressed agent instructions, removed dead code and duplicate tests.
**Decisions:** Archive at 14 days; compress via the generated template (not hand-edits alone); leave TASK-064 and other backlog tasks untouched.
**Outcome:** Version 2.4.0; tests 323 → 293; board markdown ~115 KB → ~31 KB on board (+ archive).

---

## TASK-063 — 2026-09-21
**What:** Layered parser with separate errors/warnings reaching MCP; writing is the inverse of reading.
**Decisions:** All patterns in `grammar.ts`; text outside a task no longer warns; unrecognised priority is an error, `p0` accepted.
**Outcome:** Supersedes PR #12. 210 → 323 tests.

---

## TASK-061 — 2026-09-11
**What:** Allocate from persisted nextId without routine board/archive scans.
**Decisions:** Raise the counter from already observed IDs on writes; manual additions must advance nextId.
**Outcome:** 209 tests; version 2.3.2.

---

## TASK-060 — 2026-09-11
**What:** Fixed CRLF boards parsing empty and MCP reads rewriting config.json.
**Decisions:** Split on `/\r?\n/`; reads use `persistMigration: false`.
**Outcome:** 204 tests; verified over stdio.

---

## TASK-070 — 2026-10-15
**What:** Made `plugins/taskplanner/` a Claude Code plugin whose mod opens a live board pane (`/taskplanner:board`, `/taskboard`) in the Desktop Code tab and the terminal. The pane can move tasks, create them, start them with Claude and draft edits in the prompt; a band above the prompt shows the task in progress.
**Decisions:** The mod reads `.tasks/` with the core parser and writes only through the MCP server, from `ui.press`/`ui.input` hooks. A `$.mcp.call` from a timer or `onPress` skips the mod's own `tool.check`, so auto mode refused it. The Desktop type scale is gated on Claude Code ≥ 2.1.299.
**Outcome:** 377 vitest and 16 kit tests pass on three engine versions. No top-bar launcher exists in the mods API. The smoke `counter` case still fails on main (a TASK-069 regression).

---

## TASK-082 — 2026-11-07
**What:** Clarified the Codex repository plugin versus the public skills-only ZIP and corrected the seven-tool inventory.
**Decisions:** Public bundled MCP support is tracked separately as TASK-081, including approval and Windows/macOS installation checks.

---

## TASK-080 — 2026-11-07
**What:** The Codex upload ZIP carries `supportURL` and `websiteURL`; OpenAI no longer rejects it with "Support URL is required".
**Decisions:** `submission.json` stays the single source; the packager copies all four listing URLs and the validator checks them.

---

## TASK-077 — 2026-11-03
**What:** Fixed the pre-release review findings. A failed board UI build now fails the build, watch mode rebuilds the board, the band names the real state, instructions no longer re-sort the config, unchanged files are skipped, and a failed write leaves no `.tmp` behind.
**Decisions:** Custom state names are documented as a known limitation rather than supported in 3.0.
**Outcome:** `release:check` green with 412 tests. Skipping unchanged writes saves less than the review claimed, because a real edit changes `**Updated:**`.

---

## TASK-078 — 2026-11-03
**What:** Added the 2.x → 3.0 upgrade path: an "Upgrading to 3.0" step in `update-taskplanner`, CHANGELOG upgrade notes, and removed this repository's duplicate `.mcp.json`.
**Decisions:** The skill only offers changes outside the managed markers: removing the duplicate `.mcp.json` entry, and only when the plugin's tools are loaded, and replacing `board_data` mentions. It never edits them silently.

---

## TASK-074 — 2026-11-02
**What:** Removed `taskplanner_board_data`; the board app refreshes through `taskplanner_board_visual`, which took over its `query`, `include_completed` and `limit`. 7 MCP tools remain.
**Decisions:** Every other tool has a user. `taskplanner_board` stays as the agents' compact digest, separate from the visual board, so an agent's overview does not open a board view in MCP Apps hosts.
**Outcome:** `release:check` green; the smoke test checks the exact tool list. The board app refresh in a real MCP Apps host has not been checked by hand yet.

---

## TASK-073 — 2026-11-01
**What:** Moved to one folder per harness on a domain-only core: `mcp/`, plus `views/vscode`, `mcp-app`, `claude`, `cursor` and `codex`. The three host plugins became separate folders, each with its own skills.
**Decisions:** Duplicating code between harnesses is fine. Each harness imports only core and itself, and `no-restricted-imports` overrides enforce it. Extension-only modules left core.
**Outcome:** `release:check` green; npm public types unchanged. The VSIX no longer ships repo config such as `.claude/settings.local.json`.

---

## TASK-075 — 2026-10-30
**What:** Fixed the two known defects. A failed move could lose a task, and MCP create read the whole board again.
**Decisions:** A move writes the destination first, so a failure leaves a duplicate rather than a loss. Each write gets its own temp file, and EPERM/EBUSY/EACCES renames are retried. `openBoard({ loadAllStates: false })` restores TASK-061's targeted create.
**Outcome:** `release:check` fully green for the first time since TASK-069. A concurrent read-modify-write can still lose one update (TASK-064).

---

## TASK-072 — 2026-10-29
**What:** The Claude Code band shows the next task (Next, then Backlog, skipping waiting) when nothing is in progress, and offers Set up where there is no board.
**Decisions:** The setup band shows in every repository without a board, so a fresh install is visible; the band picks from full lists, not the pane's 50-task view (PR #19 review).
**Outcome:** Merged as PR #19 (admin merge). First step of 3.0 (TASK-071); not yet checked by hand in Claude Desktop.

---

## TASK-083 — 2026-11-11
**What:** Claude's "no board here" band can be hidden for good per folder, after a confirm step.
**Decisions:** Per folder (session root) in the plugin's `$.store`; Claude only — other hosts have no such band.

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

## TASK-102 — 2026-12-11
**What:** The directory `plugin.json` loses `homepage`, `commands` and the `.tasks/` path in its description; the static check scans the whole manifest.
**Decisions:** Skills only goes to the directory, the UI waits for Verified (TASK-100). The portal's finding named only `plugin.json`, so the manifest is the one change; no appeal yet.
**Outcome:** Check for new commits in the portal after merge; if it refuses `plugin.json` again, appeal.

---

## TASK-101 — 2026-12-10
**What:** The skills-only Claude directory package is trimmed to pass the portal's text check, and a static check now guards against the flagged words.
**Decisions:** The split stays (PR #60 closed): the UI is a `.js` mod, which only a Verified organization can list. The directory skills manage only `.tasks/`; each Claude folder keeps its own skills.
**Outcome:** Re-validate in the portal after merge.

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
