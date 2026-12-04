# Backlog

## TASK-099: Directory listings: 3.1 in the Codex directory and the Cursor Marketplace
**Priority:** P2 | **Tags:** setup, ci
**Updated:** 2026-12-04 10:19

Split out of TASK-093 at the 3.1 close (2026-12-04). 3.1.0 is live on the VS Code Marketplace, Open VSX and npm, and the Claude, Cursor and Codex repository marketplaces read `main`. Two public listings are not confirmed:

- **Codex plugin directory:** the 3.1.0 skills-only ZIP (`dist/codex/taskplanner-codex-skills-3.1.0.zip`) was submitted on 2026-12-04 and is under review; the listing still shows 3.0.18. Follow it through review and publish it once approved (see `docs/CODEX_PLUGIN_SUBMISSION.md`).
- **Cursor Marketplace:** TaskPlanner has never been listed; Cursor users get the plugin through the Open VSX extension or a local copy. Submit at cursor.com/marketplace/publish as described in CONTRIBUTING.md ("Cursor Marketplace submit"), or record why not.

The Claude plugin directory is TASK-098.

Done when the daily release watch (TASK-095) shows the Codex directory on 3.1.x, and the Cursor Marketplace either lists TaskPlanner or this task records why it doesn't.

---
## TASK-098: Claude: ship TaskPlanner versions to Claude users (plugin directory and updates)
**Priority:** P1 | **Tags:** setup, ci
**Updated:** 2026-12-04 10:03

Getting a new version to Claude users doesn't work yet. Two problems seen while releasing 3.1.0 (2026-12-04):

**1. Anthropic's plugin directory refuses the plugin.** Latest check: "Validation failed · Directory policy failed". Findings, all blocking:
- **Verified organization only:** local MCP servers, mods, and files outside the allowed list (`CLAUDE.md`, `AGENTS.md`, `.claude/rules`, `.html`, `.js`, `.ts`) are accepted only from Verified organizations; ours isn't one. The allowed types are Markdown, text, JSON, YAML and images; skills go in `skills/`.
- **The mod** (`hooks/register.js`): "This plugin includes a mod — remove the mod"; the directory couldn't read it completely or follow its code (3 findings: write each call as `$.noun.method(...)`, each registration as `on("event", hook)` on its own line, pass `$` only as one whole argument to a function declared at the top of the file).
- **What the mod does, to be said in the plugin README** if it stays: it can fetch from the network and run commands or tools; it calls tools itself without the model asking (line 1720); it reads local data and the conversation and can send data out (line 1720); it submits prompts that can carry text out (line 1830).
- **`dist/mcp-server.js`**: a file the validator couldn't inspect (programs and scripts need a Verified organization; text files over 256 KB are refused).
- **Credential:** `.claude-plugin/plugin.json` — a `key` is read in `mod/test/paneView.spec.ts` and could be sent to a server; ask for it through a `userConfig` option (`sensitive: true`) or use a fake value in tests and docs.

Options to weigh: become a Verified organization; or submit a directory-only package (skills and instructions only, like the Codex directory's skills-only ZIP) from a subfolder, keeping the full plugin (MCP server, pane, band) in the repository marketplace; or both.

**2. Installed copies don't update.** The user's Claude install from the repository marketplace (local directory source) stayed on 3.0.22 from 2026-11-11 while `main` moved to 3.1.0, and Cursor imports that cached Claude plugin, so Cursor ran the 3.0.22 MCP server. Find how Claude Code updates marketplace plugins (auto-update, `claude plugin update`, version bump detection) and say in the install guide how users get a new version.

Done when Claude users can get the current version in a documented way, and the directory submission either passes or is replaced by a package that can.

---
## TASK-097: Cursor: a live TaskPlanner board in the Agents Window
**Priority:** P3 | **Tags:** ui, feature
**Updated:** 2026-12-04 10:10

In Claude Code, TaskPlanner has a live board pane beside the chat and a band above the prompt (`views/claude/mod/`). Cursor's Agents Window has neither: today Cursor gets the extension's sidebar, task list and kanban in the editor layout, and the inline MCP Apps board (`taskplanner_board_visual`) inside Agent chat, where it scrolls away with the conversation. Cursor treats the editor and the Agents Window as separate surfaces, so editor views don't close this gap.

Options to explore (unverified, from third-party write-ups of Cursor 3.x):
- **Canvas** in the Agents Window side panel: durable interactive artifacts since about April 2026, and plugins may ship canvas templates. Check whether a plugin canvas can read `.tasks/` or call our MCP tools, refresh when the board changes, and send actions back (move, start).
- **MCP Apps**: whether the `ui://` board resource can be opened in the side panel instead of inline.

**Done when** the Agents Window shows a TaskPlanner board that stays visible while its chat continues, shipped through the Cursor plugin or the extension. A Claude-style band (current task, due recurring count) is optional here: include it only if the same surface supports it cheaply.

**Follow-up, not part of this task:** a status bar item in the editor layout (VS Code and Cursor) with the task in progress, or the next one, and the due recurring count. It helps editor users but leaves the Agents Window gap open.

Sources: https://cursor.com/changelog/3-0, https://cursor.com/docs/context/mcp, https://baeseokjae.github.io/posts/cursor-3-guide-2026/, https://baeseokjae.github.io/posts/cursor-3-9-customize-page-guide-2026/

---
## TASK-096: Type the Claude mod kit test so lint has no warnings
**Priority:** P3 | **Tags:** testing, refactor
**Updated:** 2026-11-26 10:08

Deferred from the TASK-094 quality pass. `views/claude/mod/test/pane.test.ts` has the only two lint warnings in the repo (`@typescript-eslint/no-explicit-any` on the mod kit's `on` and `$`). The kit's types live in a gitignored folder, so the file is not typechecked either.

Give the kit a small local type for what the test uses (mount, press, the engine handle) and drop the `any`s. Done looks like: `npm run lint` reports 0 warnings and `npm run validate:claude-plugin` still passes.

---
## TASK-085: LinkedIn post with the TaskPlanner-in-Claude animation
**Priority:** P0 | **Tags:** docs
**Updated:** 2026-11-25 10:15

After TASK-086 (product README, install guide) and the 3.1 release with recurring tasks (epic TASK-088; it starts once TASK-093 ships 3.1). Draft a LinkedIn post announcing TaskPlanner with the animation recorded for the README (TASK-084): what it is, how it looks in Claude, and where it runs, linking to the install guide. Covers the "Announce on LinkedIn" item of TASK-076.

The user publishes the post; we hand over the text and the media file (GIF, plus MP4 if LinkedIn needs it).

---
## TASK-081: Publish the Codex plugin with bundled local MCP tools
**Priority:** P2 | **Tags:** feature, setup | **Epic:** 3.0
**Updated:** 2026-11-07 13:28

The repository-installed Codex plugin already includes a local stdio MCP server, but the public upload deliberately contains skills only. Add a supported public desktop package that includes the existing MCP tools after confirming OpenAI submission eligibility.

Acceptance criteria:
- Confirm the current OpenAI desktop-only submission requirements and obtain organization approval/allowlisting if still required; do not claim access until it is confirmed. Reference: https://developers.openai.com/plugins/deploy/desktop-only .
- Package the existing server, its MCP configuration and board UI with the seven existing skills. Reuse the shared server build; do not change task IDs, board format, or task workflow.
- Update the public packager, manifest and validators together so they support the MCP package rather than silently stripping its server. Keep a documented skills-only fallback while MCP publication is unavailable.
- Verify a clean installation discovers the tools without a duplicate project MCP entry, resolves the active workspace rather than the plugin cache, and respects host permissions. Exercise list/get/create/update/move, the board, and persistence after restart.
- Update README, submission metadata and privacy/data-access disclosures to describe the actual package and runtime requirements.

**Cross-platform:** Windows and macOS (Linux follows POSIX). Use portable Node/stdio configuration and plugin-root paths, handle spaces and Windows drive paths, avoid shell-specific launch commands, and document missing-Node errors. Run the packed-artifact and installation checks on available platforms; explicitly mark any untested OS. Allocate the next shared patch version for each implementation commit when planning the work.

---
## TASK-023: CI/CD pipeline for extension delivery
**Priority:** P4 | **Tags:** setup, ci
**Updated:** 2026-10-16 17:57

**Validation (2026-07-27):** Partially addressed — not done as originally written.

**Already in place:**
- PR CI workflow (`.github/workflows/ci.yml`): `npm ci`, lint, test, build.
- Manual release path: `npm run release:check`, `npm run package`, CONTRIBUTING publish steps (`vsce` / `ovsx`).
- Extension published on [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=refined.taskplanner) and [Open VSX](https://open-vsx.org/extension/refined/taskplanner).
- Cursor/Codex plugin packaging and validation scripts; Cursor marketplace submission documented (see TASK-035 in Done).

**Still missing:**
- Automated publish/release workflow (tag → build → publish VSIX to Marketplace/Open VSX).
- Auto-merge for PRs into `main` after checks pass.
- JetBrains Marketplace exploration (no IntelliJ plugin in repo yet).

**Scope (revised):** Add release/publish automation and optional auto-merge; treat JetBrains as a separate follow-up once TASK-019 exists.

---
## TASK-059: Move date handling to Luxon
**Priority:** P2 | **Tags:** core, refactor
**Updated:** 2026-10-15 19:48

**Prerequisite for TASK-021** (task date tracking and statistics). Do this first: TASK-021 needs calendar arithmetic — period boundaries, "last N weeks/months" — and that is where a date library earns its place. Landing it before TASK-021 avoids writing that arithmetic by hand and then migrating it.

`src/core/util/time.ts` is 37 hand-written lines: one regex, a five-component round-trip check, two formatters, `isWaiting` and `daysSince`. It is correct and covered by mutation-checked tests, but PR #8 review found two bugs in that round-trip (`12:99` parsed as 13:39; years `0000`–`0099` remapped into the 1900s), which is the class of mistake a library does not make.

### Why Luxon, measured 2026-08-28

All four candidates reject `12:99`, `2026-02-31` and `2026-09-03 soon`, so any of them fixes that class. The separator is UTC:

| library | UTC out of the box | minified | gzipped | status |
| --- | --- | --- | --- | --- |
| **Luxon** | **yes** | 71 KB | 22 KB | maintained, by a moment maintainer |
| moment | yes | 61 KB | 20 KB | **maintenance mode, not for new projects** |
| dayjs | **no** — silently local | 13 KB | 5.5 KB | maintained |
| date-fns | **no** — silently local | 150 KB | 31 KB | maintained |

`dayjs.utc(v, formats, true)` and `date-fns` `parse()` return local time even with the utc plugin: `2026-08-27` came back as `2026-08-26T21:00Z` on a UTC+3 machine. That silently reintroduces the local/UTC split TASK-057 removed, and it would affect every date rather than only malformed ones — so the two smallest options are disqualified on correctness, not size.

moment is excluded because its own maintainers declare it a legacy project in maintenance mode.

### Scope

- Replace the body of `parseTimestamp` with `DateTime.fromFormat(value, format, { zone: 'utc' })` over the two accepted formats. This is the only seam; every other function already routes through it.
- Keep the public signatures — `parseTimestamp`, `currentTimestamp`, `currentDate`, `isWaiting`, `daysSince` are exported from `src/core/index.ts` and are public API of `@smekai/taskplanner`.
- Luxon becomes a real dependency bundled by esbuild into the extension and the npm library; check `dist/extension.js` growth is acceptable (~22 KB gzipped) before committing.
- The existing tests in `src/test/core/parser.test.ts` are the acceptance criteria — they must pass unchanged, including the two-digit-year and out-of-range-time cases. Note one deliberate difference: Luxon parses `0050-01-01` as year 50, while the current code rejects it. Decide whether to keep rejecting it or accept the more correct behaviour, and record the choice.

Do not take this on for its own sake — if TASK-021 is dropped, the hand-written version is correct and tested, and this stays worth doing only for the maintenance argument.

---
## TASK-064: Write only the part of a state file that changed
**Priority:** P2 | **Tags:** core
**Updated:** 2026-11-25 20:06

Every board write rewrites the whole state file. `serializeBoard` copies the bytes of unchanged tasks verbatim, but it still copies them, and `writeFileAtomic` then writes the file from scratch.

Real sizes, which is what settles this:

    this repository   .tasks/DONE.md      84 KB
    isotopy           .tasks/DONE.md     336 KB, growing per completed task
    isotopy           .tasks/NEXT.md      33 KB

I underestimated this earlier by reasoning about a 40 KB file. Moving one task to Done in Isotopy rewrites 336 KB to add about 2 KB, and the file only grows.

## Three parts, increasing in cost and risk

### 1. Do not write when nothing changed

**Done in 3.0 by TASK-077** (commit ef92791): `prepareState` marks a byte-identical result `isUnchanged` and `commitWrites` skips it, covered in `test/core/fileStore.test.ts`. TASK-092 confirmed it. This task keeps parts 2 and 3.

### 2. Append a section instead of rewriting the file

Adding a task to a state file needs no cut: the section is not in the file yet. `createTask`, and a `moveTask` into its destination, are pure appends. Open the file, seek to the end, write the section.

This is where the 336 KB lives: **an append that writes 2 KB instead of 336 KB**, with no change to the order of anything and nothing to decide. It is the largest win in the task and the cheapest to reason about.

### 3. Cut and append for an edited section

Proposed: to change a task, remove its section and write the new version at the end of the file.

This removes the problem that blocks a naive in-place patch — a new section is almost never the same length as the old one, so patching in place would mean shifting the whole tail. Appending sidesteps the length entirely.

A regular file still cannot have bytes removed from the middle, so the cut costs a write of everything after the section plus a truncate. Average saving is about half the file; a task at the end saves nearly all of it, a task at the top saves nothing.

**The good part, which is the point of the design:** after one edit the task sits at the end, so every further edit to it is cheap. That matches how the board is actually used — an agent touches one task repeatedly (move to In Progress, add a plan, update, move to Done) while everything else stays still.

## What this costs, and the decision it needs

**The order of tasks in the file changes on every edit.** That is invisible under the default `priority` sort, but two things do depend on file order:

- `sortBy: 'file'` is a real option in `taskFilter.ts` and means "show them in the order the file has them"
- drag-and-drop in the task list calls `reorderTaskToIndex`, which exists only to let someone choose that order

So a person could drag a task into place, edit it, and watch it jump to the bottom. `CLAUDE.md` already says order within a file carries no meaning beyond the insertion point, which argues the other way. Deciding this is the first step of part 3, not an implementation detail of it.

**Atomicity.** `writeFileAtomic` writes a temporary file and renames it, so a crash leaves either the old file or the new one. Appending and truncating in place give that up: an interruption can leave a half-written section, and a board is edited by a person and an agent at the same time. Mitigations to weigh: append the new section before cutting the old one, so an interruption leaves a duplicate id — which the duplicate detector already handles — rather than a lost task.

## Groundwork already in place

- `splitSections` computes each section's byte offsets and currently throws them away. Carrying `[start, end)` on `RawSection` is a small change.
- `sameTask` already answers which tasks did not change.
- `FileStore.prepareState` / `commitWrites` already separate deciding what to write from writing it, which is where an append or a partial write would slot in.

## Verification

- The byte-identity invariant in `roundTrip.test.ts` must keep passing: whatever the write path does, reading a board and writing it back unchanged returns the same bytes.
- For part 3, if it is taken: a test that an interruption between the append and the cut leaves the task findable rather than lost.

---

## TASK-062: Run the published-artifact smoke test under Vitest instead of a hand-rolled script
**Priority:** P3 | **Tags:** testing
**Updated:** 2026-09-21 09:21

`scripts/smoke-test-mcp-server.js` is ~475 lines of plain CJS: a hand-rolled `expect()` (line 29), a hand-rolled `log()` for progress, and a 110-line `McpClient` implementing JSON-RPC over stdout (lines 39–110). Raised in review of PR #11: should it be TypeScript, or component-style tests instead of a script?

**The existing framework can run it.** Vitest has no trouble with a file that spawns children. The constraint is not the framework: the test packs the package, installs the tarball into an empty temp directory and starts processes — 30–60 seconds, and it requires `npm run build` to have run first. The unit suite is 209 tests in well under a second and runs on every commit; putting this in the same run would slow every commit and make unit tests depend on whether the project is built.

So the question is not "Vitest or not" but "which Vitest project", and TypeScript comes free either way: making it TS and moving it to Vitest are the same decision, not two.

### Option 1 — a separate Vitest project

`vitest.config.smoke.ts`, run from `npm run smoke:mcp-server`, excluded from `npm test`. Real `expect()` with proper diffs on failure, named cases instead of `log()` lines, per-case isolation. TypeScript follows from the move rather than being the goal.

### Option 2 — leave it a Node script

All ten files in `scripts/` are plain CJS Node scripts, and this one validates the build, so it should not depend on the build. Converting only this one is inconsistent. If this is the answer, reply on the review thread and close it.

### Option 3 — independent of the above: drop the hand-rolled client

Replace `McpClient` with `Client` + `StdioClientTransport` from `@modelcontextprotocol/sdk`, already in `devDependencies`. That is the single biggest simplification available here, roughly 110 lines deleted.

The package is ESM-only (`"type": "module"`), which is exactly why today's CJS script does not use it. Under Vitest the constraint disappears, so Option 3 is easiest alongside Option 1 — though a CJS script could also reach it through a dynamic `import()`.

### What must not be lost in any move

- **The `bin` check** (lines 343–348): `npm publish` silently drops a `bin` path starting with `./` while `npm pack` keeps it, so the tarball under test passes while the published package ships with no `bin`. This was a real incident; it is the reason the check exists.
- **`childEnv()`** (lines 112–118): strips `TASKPLANNER_WORKSPACE_ROOT`, `CURSOR_WORKSPACE_ROOT`, `VSCODE_WORKSPACE_ROOT`, `PWD` and `INIT_CWD` so that a passing run proves the variable under test is what located `.tasks/`. Without it a green run proves nothing.
- Running against the **packed and installed tarball**, not the working tree.

---

## TASK-019: IntelliJ IDEA extension and Julia format support
**Priority:** P3 | **Tags:** feature
**Updated:** 2026-07-27 13:35

**Validation (2026-07-27):** Still needed — no implementation in repo. README lists JetBrains IDEs as planned. `src/core/` has no `vscode` imports and is reused by the MCP server and plugins today, but there is no IntelliJ/Kotlin/Gradle project and no Julia-related code or docs beyond this task title.

**Scope:**
- New IntelliJ plugin that reuses `src/core/` for parse/serialize/store.
- Clarify **Julia format** before implementation (no definition in codebase — confirm whether this means a Julia-language task file format, a person/project name, or something else).

---

## TASK-021: Task date tracking and statistics
**Priority:** P3 | **Tags:** feature, core
**Updated:** 2026-08-28 07:52

**Blocked on TASK-059** (move date handling to Luxon). Do that first — the statistics here need calendar arithmetic (period boundaries, "last N weeks/months"), which is exactly what the current hand-written `src/core/util/time.ts` does not cover and what a date library exists for. Starting here first means writing that arithmetic by hand and migrating it afterwards.

**Validation (2026-07-27):** Partially addressed — statistics not done; date tracking is incomplete.

**Already in place:**
- `updatedAt` on `Task`; parsed/serialized as `**Updated:**` in markdown.
- Auto-set on create, update, and move (`taskStore.ts`).
- Shown in list cards, Kanban, detail view, and MCP output.
- List filter: group-by **Date** uses `updatedAt` (day bucket).
- Text search matches `updatedAt`.

**Still missing:**
- `createdAt` and `finishedAt` (or equivalent) fields and markdown metadata.
- Statistics UI or reports (cycle time, throughput, performance metrics).

**Scope (revised):** Add created/finished dates with parser/serializer support; build statistics view or export on top of the date fields. Do not re-implement `updatedAt` or group-by-date. All new date parsing and formatting goes through `src/core/util/time.ts` — the board is UTC everywhere and nothing else parses or formats a date.

---
