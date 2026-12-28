# Backlog

## TASK-113: Refactor the whole codebase: small functions, flat conditions, no duplication
**Priority:** P1 | **Tags:** refactor, core, ui | **Epic:** 3.2
**Updated:** 2026-12-28 09:00

Bring all hand-written code to the usual refactoring standards (Martin Fowler, *Refactoring*). TASK-107 reviewed the architecture and fixed bugs; it did not reshape long or nested functions. Behaviour, the board format and the public API of `@smekai/taskplanner` stay the same.

### Measured on 2026-12-28
ESLint over `src`, `mcp/src`, `views/vscode/src`, `views/claude/mod/src` and `views/mcp-app`, tests left out. 76 places are over the limits below: VS Code 40, core 20, Claude pane 10, MCP server 4, MCP app 2.

| Limit | Places over it | Examples |
| --- | --- | --- |
| Function up to 50 lines | 20 | `kanbanHtml` 468, `taskListHtml` 435, `taskDetailHtml` 389, `getWebviewHtml` 202, `activate` 123, `buildInstructionContent` 121 |
| Cyclomatic complexity up to 10 | 21 | `runPress` 22, `serializeTask` 18, `sameTask` 18, `TaskListPanel.handleMessage` 18, the MCP update handler 16, `parseCron` 15 |
| Blocks nested up to 2 deep | 25 | `KanbanPanel.update` and `TaskListPanel.update`, 4 deep |
| Up to 4 parameters | 6 | `utcDate` 6, `dispatch`, `registerInitCommand` |
| No nested ternaries | 4 | `taskFilter.ts`, `runLogFile.ts`, `cron.ts`, `paneView.ts` |

Copied blocks are few and short: the message cases both VS Code panels share, the sort menu in `kanbanHtml` and `taskListHtml`, the task fields of create and update in `mcp/src/server.ts`, and the options of `filterAndPaginate` and `groupTasks`. Logic that repeats in different words has to be found by reading.

### What to do
- **Long function:** Extract Function until each one does one thing at one level of detail.
- **Nested conditions:** guard clauses, Decompose Conditional, a named predicate instead of a compound `if`.
- **Many `if`s or cases over one value:** a lookup table or a discriminated union. Panel messages become typed unions, so the `msg.x as string` casts go away.
- **Duplication:** one named function inside core or inside a harness. Copies between harnesses stay; that is the repository's rule.
- **Long parameter list:** a named options object.
- **Names:** rename what needs reading twice.

### Order
Phase F of TASK-103. TASK-111, TASK-109 and TASK-112 come first, because they split the largest files. This task then takes the functions still over the limits, the repeated logic, and the lint rules.

### Rules
- One refactoring per commit, tests green after each. Code without a test gets one first, checked by breaking the code.
- No splitting for the number alone: a flat exhaustive `switch` (`runPress`) or a flat comparison (`sameTask`) may stay, with an ESLint exemption on that function.
- The bundles must not grow noticeably.

**Done when** the limits are ESLint errors in `npm run lint`, lint passes, every exemption is listed in the done-summary with its reason, and the release gate passes.

---
## TASK-112: Claude pane: one state object instead of 28 module variables
**Priority:** P2 | **Tags:** ui, refactor | **Epic:** 3.2
**Updated:** 2026-12-28 09:00

Finding 17 of the architecture review (TASK-107).

`views/claude/mod/src/register.ts` keeps the pane's state in 28 module-level `let` variables, and each handler changes some of them. Which combinations are possible (a draft, an open task, a missing board, a refresh in progress) can only be found by reading all handlers.

- Put the state and its changes into a pure module without `$`, so Vitest can test the transitions.
- Keep the form the plugin directory's validator needs: `$.noun.method(...)` written in full, `$` passed only to top-level functions, one-line `on(...)` registrations (`views/claude/CLAUDE.md`).

**Done when** `register.ts` holds only calls to `$` and one state object, and the kit test passes unchanged.

---
## TASK-111: Split taskStore.ts and the MCP server.ts by responsibility
**Priority:** P2 | **Tags:** core, refactor | **Epic:** 3.2
**Updated:** 2026-12-28 09:00

Finding 16 of the architecture review (TASK-107). Easier after the lazy loading of Done and Rejected is gone.

- **`src/core/store/taskStore.ts`** reads the board, changes it and archives it. Archiving is the first part to take out: it needs only the Done tasks, the work log and the archive files. Reading and changing can follow.
- **`mcp/src/server.ts`** registers eight tools in one file. One module per tool, with the shared schemas and answers beside them.

Behaviour stays the same. `TaskStore` keeps its public methods, and every change still goes through `TaskStore.change`, so nothing writes outside the lock.

---
## TASK-110: Drop the lazy loading of Done and Rejected
**Priority:** P3 | **Tags:** core, refactor
**Updated:** 2026-12-27 21:42

Finding 15 of the architecture review (TASK-107).

`TaskStore` reads Done and Rejected only on demand. Measured on 2026-12-27: opening a board with a 340 KB `DONE.md` takes 7.6 ms with everything and 4.2 ms without. VS Code loads everything on each change anyway, to look for duplicates. The price is a second state for every state file (`deferredUnloadedStates`, `deferredSectionCounts`, `ensureStateLoaded`, display counts) in the store, the VS Code panels and the Claude pane.

- **Decide first:** `isDeferredStateName`, `ensureStateLoaded` and `isStateDeferredUnloaded` are public API of `@smekai/taskplanner`. Either keep them as thin leftovers, or do this in the next major version.
- `include_completed` of `taskplanner_board_visual` has to keep its meaning for the board in MCP hosts.

**Done when** the store has one way to hold a state, and the measurements are repeated.

---
## TASK-109: VS Code webviews: scripts and styles in real files, checked by types and lint
**Priority:** P2 | **Tags:** ui, refactor | **Epic:** 3.2
**Updated:** 2026-12-28 09:00

Finding 14 of the architecture review (TASK-107).

`kanbanHtml.ts`, `taskListHtml.ts` and `taskDetailHtml.ts` hold their browser scripts and most of their styles inside template strings, so neither TypeScript nor ESLint sees them, and only a browser shows a mistake. `views/mcp-app` already has real `.ts` and `.css` files that esbuild puts into one page.

- Move the scripts and styles out, one page at a time, with `sharedUi.ts` first.
- Keep the nonce-only CSP and the state that survives a re-render (`keepViewStateScript`).
- `views/vscode/test/panels.test.ts` covers the messages between the page and the extension; keep it passing.

**Done when** no webview script lives in a string, and the build output still ships as one extension bundle.

---
## TASK-108: Codex directory: a plugin with the MCP server, if OpenAI grants access
**Priority:** P3 | **Tags:** setup, feature
**Updated:** 2026-12-26 12:23

Part 2 of TASK-081, split off on 2026-12-26 because it waits for OpenAI.

OpenAI takes plugins with a local MCP server only from approved partners: https://developers.openai.com/plugins/deploy/desktop-only. The organization ID goes to an OpenAI representative; the pages name no public request form.

- **First, the user** asks OpenAI for local MCP access. Nothing else can start before the answer.
- **Then:** a separate package with the server, its MCP configuration, the board UI and the seven skills. The packager, the manifest and the validators change together. It is a new submission, because an MCP server cannot be added to a published skills-only plugin: https://developers.openai.com/plugins/deploy/submission

Until then the directory plugin stays skills-only, and its users add the server with `codex mcp add` or `.codex/config.toml` (TASK-081).

---
## TASK-106: 3.2 docs, quality pass and release on every store
**Priority:** P1 | **Tags:** docs, ci | **Epic:** 3.2
**Updated:** 2026-12-28 09:00

Phase H of TASK-103. Last in the epic, after phases A–G.

- **Quality:** a short `/code-quality` pass over what changed after TASK-107, which reviews the whole solution.
- **Docs already out of date:** `docs/CODEX_PLUGIN_SUBMISSION.md` links to `learn.chatgpt.com/docs/submit-plugins`, which returns 404. The current pages are under `developers.openai.com/plugins/`. (The wording about Anthropic's plugin directory was fixed with TASK-081.)
- **Changelog:** a `[3.2.0]` section with the date, written for users.
- **Gate:** `npm run release:check` and the `pre-review` skill.
- **Hand checks before publishing:** Claude, VS Code, Cursor and Codex, as for 3.1.
- **Publish:** VS Code Marketplace, Open VSX, npm, the three repository marketplaces on `main`, and new packages for the Claude and Codex directories. Tag `v3.2.0` and a GitHub Release.

**Done when** the daily release watch shows 3.2 on the VS Code Marketplace, Open VSX and npm, and the directory packages are submitted.

---
## TASK-103: TaskPlanner 3.2 release: runs out of git, the right board, MCP in Codex
**Priority:** P0 | **Tags:** feature, core, setup, docs | **Epic:** 3.2
**Updated:** 2026-12-28 09:00

Scope for 3.2, agreed 2026-12-25: fix what 3.1 left broken, and make the MCP tools easy to get in Codex. Refactoring of the whole codebase added 2026-12-28.

### Phases, in order
- A. TASK-104: recurring run logs stay out of git. **Done 2026-12-25.**
- B. TASK-105: an explicit `workspace_root` never opens another board. **Done 2026-12-26.**
- C. TASK-081: MCP tools in Codex without waiting for OpenAI's approval. **Done 2026-12-26.**
- D. TASK-064, part 2 only: a new section is appended instead of rewriting the state file. **Rejected 2026-12-26:** measured, nothing to win.
- E. TASK-107: architecture review of the whole solution, and code cleanup. **Done 2026-12-27:** several agents can write to one board without losing work.
- F. Refactoring of the whole codebase, one PR per task: TASK-111 (`taskStore.ts` and `server.ts` by responsibility), TASK-109 (webview scripts in real files), TASK-112 (Claude pane state), then TASK-113 (small functions, flat conditions, no duplication, limits in lint). **Next.**
- G. TASK-096 and TASK-062: no lint warnings, and the smoke test under Vitest.
- H. TASK-106: docs, quality pass and release. Last.

### Not in 3.2
- TASK-021 with TASK-059 (dates and statistics): the candidate theme for 3.3.
- TASK-110: dropping the lazy loading of Done and Rejected changes the public API.
- TASK-097 (Cursor Agents Window), TASK-023 (publish automation), TASK-019 (IntelliJ).
- TASK-108 (the MCP server in the Codex directory) waits for OpenAI.
- TASK-100 waits for the Verified status at Anthropic. TASK-099 follows the store reviews on its own.

---
## TASK-100: Claude: restore the full plugin in the directory after Verified
**Priority:** P2 | **Tags:** setup, ci
**Updated:** 2026-12-04 20:42

Follow-up to TASK-098. The directory package under `views/claude/plugin` ships skills only so an unverified organization can list; the full plugin (pane, band, local MCP server) lives in `views/claude/full` for the repository marketplace.

**Start when** the Anthropic developer portal shows the organization as Verified (mods, local MCP servers, and `.js`/`.html` accepted).

**Steps:**
1. Move `views/claude/full` back into `views/claude/plugin` (manifest with `mcpServers`, hooks, dist, ui, disclosures README).
2. Point `.claude-plugin/marketplace.json` `source` back at `./views/claude/plugin`.
3. Undo the build/version/validator split that treated the two folders separately (esbuild, bump-version, validate-versions, validate-claude-plugin, CI).
4. Re-run `npm run release:check` and the `pre-review` skill, then Re-validate in the portal.

**Done when** the Claude plugin directory serves a version that includes the board pane and the MCP server, and repository-marketplace installs still work from the same folder.

---
## TASK-099: Directory listings: 3.1 in the Codex directory and the Cursor Marketplace
**Priority:** P2 | **Tags:** setup, ci
**Updated:** 2026-12-04 10:19

Split out of TASK-093 at the 3.1 close (2026-12-04). 3.1.0 is live on the VS Code Marketplace, Open VSX and npm, and the Claude, Cursor and Codex repository marketplaces read `main`. Two public listings are not confirmed:

- **Codex plugin directory:** the 3.1.0 skills-only ZIP (`dist/codex/taskplanner-codex-skills-3.1.0.zip`) was submitted on 2026-12-04 and is under review; the listing still shows 3.0.18. Follow it through review and publish it once approved (see `docs/CODEX_PLUGIN_SUBMISSION.md`).
- **Cursor Marketplace:** TaskPlanner has never been listed; Cursor users get the plugin through the Open VSX extension or a local copy. Submit at cursor.com/marketplace/publish as described in CONTRIBUTING.md ("Cursor Marketplace submit"), or record why not.

The Claude plugin directory is TASK-098.

Done when the daily release watch (TASK-095) shows the Codex directory on 3.1.x, and the Cursor Marketplace either lists TaskPlanner or this task records why it doesn't.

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
