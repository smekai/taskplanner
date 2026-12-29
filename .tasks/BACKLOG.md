# Backlog

## TASK-118: Add fix hints to built-in lint messages
**Priority:** P3 | **Tags:** ci
**Updated:** 2026-12-29 19:48

A formatter should append a short fix hint to messages from built-in lint rules, so an agent reading the failure knows what to change.

---
## TASK-117: Lint and typecheck scripts/*.js
**Priority:** P3 | **Tags:** ci
**Updated:** 2026-12-29 19:48

About 1500 lines of scripts/*.js have no lint or typecheck. Add both without changing script behaviour.

---
## TASK-116: Enable erasableSyntaxOnly
**Priority:** P3 | **Tags:** refactor
**Updated:** 2026-12-29 19:48

erasableSyntaxOnly currently fails in about 15 places, including the Priority enum and parameter properties. Those shapes are part of the public API, so the change needs its own task.

---
## TASK-115: Remove isDeferredStateName from the public API
**Priority:** P3 | **Tags:** refactor
**Updated:** 2026-12-29 19:48

isDeferredStateName is an alias of isCompletedStateName. Both are exported from src/core/index.ts, so removing the alias is a breaking API change and needs its own task.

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
**Updated:** 2026-12-29 11:30

Scope for 3.2, agreed 2026-12-25: fix what 3.1 left broken, and make the MCP tools easy to get in Codex. Refactoring of the whole codebase added 2026-12-28.

### Phases, in order
- A. TASK-104: recurring run logs stay out of git. **Done 2026-12-25.**
- B. TASK-105: an explicit `workspace_root` never opens another board. **Done 2026-12-26.**
- C. TASK-081: MCP tools in Codex without waiting for OpenAI's approval. **Done 2026-12-26.**
- D. TASK-064, part 2 only: a new section is appended instead of rewriting the state file. **Rejected 2026-12-26:** measured, nothing to win.
- E. TASK-107: architecture review of the whole solution, and code cleanup. **Done 2026-12-27:** several agents can write to one board without losing work.
- F. TASK-062: the smoke test under Vitest and in CI, and no lint warnings, with TASK-096 merged in. **Done 2026-12-29.**
- G. TASK-113: refactoring of the whole codebase, with TASK-109 to TASK-112 merged in. **Done 2026-12-29.**
- H. TASK-106: docs, quality pass and release. **Next.** Last.

### Not in 3.2
- TASK-021 with TASK-059 (dates and statistics): the candidate theme for 3.3.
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
