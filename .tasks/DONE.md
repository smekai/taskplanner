# Done

## TASK-119: Make the code standard and its checks portable to other repositories
**Priority:** P2 | **Tags:** ci, docs
**Updated:** 2026-12-31 08:03

`docs/AI_CODE_STANDARD.md` was written to be reused, but its checks hold TaskPlanner's folders as constants. Move those into a settings file, so gamx, Isotopy and ShareTravel run the same scripts with their own settings.

### Plan

- `scripts/code-standard/` holds the three checks and is copied whole into other repositories; `code-standard.json` holds what was a constant in them.
- Old findings: `code-standard-baseline.json`, a count per file that may only shrink. TaskPlanner has none.
- New: `.tsx`, comments in JSX and empty blocks (one was found here), links in guides, `exemptReturnTypes` for Isotopy's style builders.
- The standard: 150 lines for `.tsx`, how to adopt it in existing code, local exceptions.
- Reviews: uses and calls are matched by declaration, not by spelling, for nano-functions and for call depth; links are read with titles, parentheses, queries, bad escapes and reference definitions; ignored folders are never opened, also when a `*` selects them.
- Each guard was broken once and a test failed.

---
## TASK-114: Make the codebase cheaper for agents to read and harder to get wrong
**Priority:** P1 | **Tags:** refactor, ci, docs
**Updated:** 2026-12-29 19:49

Truthful agent guides, type-checked tests, typed lint, parsing instead of casts, and limits on nano-functions and call-chain depth. Portable standard at the end so the same rules can be reused in other repos.

### Plan

- Agent guides now match the tree; lint fails if a named path is missing or the CLAUDE.md and AGENTS.md headers drift.
- Tests are typechecked. Store, config and archive tests follow AAAAA.
- ESLint 9 with typed rules. JSON is parsed at boundaries. Stricter tsc flags are on.
- Nano-functions were inlined. Call depth is checked: 5 in a file, 10 across files as a warning. register.ts and paneView.ts keep named exceptions.
- Shared rules are in docs/AI_CODE_STANDARD.md. Deferred work is TASK-115 through TASK-118.
- Tests 749 (baseline 744). Bundles grew: extension 158301, MCP 252588, Claude pane 70887.

---
## TASK-113: Refactor the whole codebase: small functions, flat conditions, no duplication
**Priority:** P1 | **Tags:** refactor, core, ui | **Epic:** 3.2
**Updated:** 2026-12-29 11:30

All code refactoring of 3.2 in one task: bring the hand-written code to the usual standards (Martin Fowler, *Refactoring*). TASK-107 reviewed the architecture and fixed bugs; it did not reshape the code. TASK-109, TASK-110, TASK-111 and TASK-112 are merged in here. Behaviour, the board format and the public API of `@smekai/taskplanner` stay the same.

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

### Steps, in order
1. **One way to hold a state (was TASK-110).** `TaskStore` reads Done and Rejected only on demand, which saves 3.4 ms on a 340 KB `DONE.md` and costs a second state for every state file (`deferredUnloadedStates`, `deferredSectionCounts`, display counts) in the store, the VS Code panels and the Claude pane. Drop it. The public names `isDeferredStateName`, `ensureStateLoaded` and `isStateDeferredUnloaded` stay as thin leftovers until the next major version. `include_completed` of `taskplanner_board_visual` keeps its meaning.
2. **Split by responsibility (was TASK-111).** `src/core/store/taskStore.ts`: archiving comes out first, then reading and changing. `mcp/src/server.ts`: one module per tool, with the shared schemas and answers beside them. Every change still goes through `TaskStore.change`, so nothing writes outside the lock.
3. **VS Code webviews in real files (was TASK-109).** Scripts and styles leave the template strings, one page at a time, `sharedUi.ts` first, as `views/mcp-app` already does. Keep the nonce-only CSP and the state that survives a re-render. The extension still ships as one bundle.
4. **Claude pane state (was TASK-112).** One state object in a pure module without `$` instead of 28 module variables in `register.ts`, with its transitions tested in Vitest. Keep the form the plugin directory's validator needs (`views/claude/CLAUDE.md`); the kit test passes unchanged.
5. **Everything still over the limits, and the repeated logic.**
6. **The limits become ESLint errors** in `npm run lint`.

### Techniques
- **Long function:** Extract Function until each one does one thing at one level of detail.
- **Nested conditions:** guard clauses, Decompose Conditional, a named predicate instead of a compound `if`.
- **Many `if`s or cases over one value:** a lookup table or a discriminated union. Panel messages become typed unions, so the `msg.x as string` casts go away.
- **Duplication:** one named function inside core or inside a harness. Copies between harnesses stay; that is the repository's rule.
- **Long parameter list:** a named options object.
- **Names:** rename what needs reading twice.

### Rules
- One refactoring per commit, tests green after each. Code without a test gets one first, checked by breaking the code.
- No splitting for the number alone: a flat exhaustive `switch` (`runPress`) or a flat comparison (`sameTask`) may stay, with an ESLint exemption on that function.
- The bundles must not grow noticeably.

**Done when** no webview script lives in a string, the store has one way to hold a state, the limits are ESLint errors and lint passes, every exemption is listed in the done-summary with its reason, and the release gate passes.

### Plan

- **Limits:** 76 places were over them, none is now. They are ESLint errors for all sources; tests are exempt. One exemption: `runPress` in the Claude pane, a flat exhaustive `switch` over 17 kinds of press.
- **Core:** every state is read the same way. `TaskStore` only changes the board; `BoardContents` holds what was read, `boardArchive.ts` and `usedTaskIds.ts` do the rest. The public API is unchanged.
- **MCP server:** one module per tool in `mcp/src/tools/`.
- **VS Code:** page scripts and styles are real files in `src/pages/`, bundled into the extension as text by `scripts/webview-pages.js`. Messages are typed with one handler each. Commands take a `Project`.
- **Claude pane:** one `PaneState` with pure transitions (`paneState.ts`) instead of 28 variables. **MCP board:** HTML, collapsed columns and wiring in separate files.
- **Checked:** a snapshot of 296 steps compared after every commit, 148,600 random inputs through old and new core functions, old and new pages in a browser, 49 guards broken one at a time.
- **Pull requests:** 72, 73 and the third one.
- **Not checked by hand** in the real VS Code, Cursor and Claude; that is part of TASK-106.

---
## TASK-062: Test tooling: the smoke test under Vitest, and a typed Claude kit test without lint warnings
**Priority:** P3 | **Tags:** testing, refactor | **Epic:** 3.2
**Updated:** 2026-12-29 08:45

Phase F of TASK-103, before the refactoring (TASK-113), so the packed server has a safety net when `server.ts` is split. TASK-096 is merged in here as part 2. One PR.

### Part 1: the smoke test under Vitest
`scripts/smoke-test-mcp-server.js` is plain CJS with its own `expect()`, its own `log()` and its own `McpClient` that speaks JSON-RPC over stdout. Raised in review of PR #11.

- **A separate Vitest project:** `vitest.config.smoke.mts`, run from `npm run smoke:mcp-server` and excluded from `npm test`. It packs the package, installs it into an empty temp directory and starts processes, and it needs `npm run build` first, so it must not slow the unit tests down.
- **TypeScript, with real `expect()` diffs and named cases** instead of `log()` lines.
- **The SDK's client:** `Client` and `StdioClientTransport` from `@modelcontextprotocol/sdk`, already in `devDependencies`, replace `McpClient`.
- **In CI** on every pull request, after the build (decided 2026-12-29).

What must not be lost:
- **The `bin` check:** `npm publish` silently drops a `bin` path starting with `./` while `npm pack` keeps it, so the tarball under test passes while the published package ships with no `bin`. This was a real incident.
- **A clean environment:** no variable that could name a workspace reaches the server, so a passing run proves the variable under test is what located `.tasks/`.
- **The packed and installed tarball** is what runs, not the working tree.
- **The parallel creates** from several servers on one board (TASK-107).

### Part 2: a typed Claude kit test (was TASK-096)
`views/claude/mod/test/pane.test.ts` has the only two lint warnings in the repo (`@typescript-eslint/no-explicit-any` on the mod kit's `on` and `$`). The kit's types live in a gitignored folder, so the file is not typechecked either. Give the kit a small local type for what the test uses (mount, press, the engine handle) and drop the `any`s.

**Done when** `npm run smoke:mcp-server` runs under Vitest with every check of the old script, the script is deleted, `npm run lint` reports 0 warnings, and `npm run validate:claude-plugin` passes.

### Plan

- **Smoke test:** 72 named tests in `mcp/test/smoke/` replace the 774-line script. The package is packed and installed once per run; each file has its own server and each test its own temporary board. About 4 s instead of 6 s on Windows.
- **Environment:** the SDK's client passes only PATH, HOME and the like, so the old list of variables to strip is gone. It had missed `CLAUDE_PROJECT_DIR`. A test holds the property.
- **Changed on purpose:** the environment-variable check uses a temporary board, not this repository's own. `TASKPLANNER_MCP_SERVER_PATH` is gone; nothing used it.
- **Kit test:** `views/claude/mod/test/kit.d.ts` types what `pane.test.ts` uses; the test is typechecked now. `npm run lint` fails on any warning.
- **CI** runs the smoke test on Linux after the build.
- Checked by breaking the package or the server in 8 ways; each time the matching test failed.

---
## TASK-107: Architecture review of the whole solution, and code cleanup
**Priority:** P1 | **Tags:** core, refactor | **Epic:** 3.2
**Updated:** 2026-12-27 22:07

Phase E of TASK-103, before TASK-096 and TASK-062. Asked for by the user on 2026-12-25: check the architecture of the whole solution again, and bring the code in order.

### Scope
The whole repository, not only what 3.2 changed: `src/core/`, `mcp/`, `views/vscode/`, `views/mcp-app/`, `views/claude/mod/`, the scripts and the tests. Built files are out.

### How
1. **Review, read-only.** Follow `/code-quality` (Part 3) with the scope widened to the whole repository. Questions for the architecture itself:
   - Does each module have one reason to change, and is every rule about tasks in core rather than in a harness?
   - Is there one clear way to read, change and write a board, and is it safe when several agents and editors work on it at once?
   - Which large files (webviews, `server.ts`, `taskStore.ts`) should be split, and along which line?
   - What can be deleted?
2. **Report** the ranked findings in `### Plan`, then stop: the user picks what to fix.
3. **Fix** what was picked, one finding per commit, behaviour unchanged unless the finding is a bug. The rest becomes its own tasks.

### Already found
- **A write from an open store loses other people's edits.** Reproduced on 2026-12-25: a store reads `NEXT.md`, someone else renames one task there and adds another, then the store updates a third task. The rename and the new task disappear. `TaskStore.commit` serializes the tasks it holds in memory over the file it has just read. The MCP server opens the board anew on every call and VS Code reloads on file changes, so the window is short, but nothing closes it. TASK-104 fixed this for moving run history only (`FileStore.replaceIfUnchanged`). TASK-064 (append instead of rewrite) was rejected after measuring, so the write path stays atomic and whole-file; the numbers are in that task.

### Done when
- The user has seen the findings and chosen what to fix.
- The chosen findings are fixed, and `npm run release:check` passes.
- The rest has tasks.

### Plan

The review (2026-12-27) found that the layering holds, but changing a board was not safe with several writers. The user picked groups 1 and 2 for 3.2.

**Wrong or lost data, fixed**
- **Parallel writes.** Every change goes through `TaskStore.change`: take `.tasks/.write-lock`, read the files again, apply, write only if they are still what was read. The lock is for TaskPlanner processes, the check for editors.
- **`config.json`** is written atomically. An empty or broken file stops a change instead of being replaced by defaults, and a byte order mark is accepted. Settings go through `ConfigManager.change`, which changes the current file, not an old copy.
- **IDs** come from every state and the archive, not only from the counter.
- **Auto-fix duplicates** finds the copies again when it runs. **Archiving** compares content, not IDs.
- **VS Code** reports a change that could not be saved and keeps the form open; the form sends only the fields the user changed.
- **Recurring tasks** follow one rule in core (`placementRefusal`) for create and move, and no view offers what it refuses. A recurring task goes neither to Done nor to In Progress, as the instructions already said.
- **After the review of PR #68:** each file is checked again right before it is replaced, and a move interrupted by an editor is finished without losing the edit. States are read from `config.json` inside the lock. No ID is given out while a file that may use it cannot be read. A lock whose remover died is taken over too. In the VS Code form, Back waits for the pending save.
- **Build with AI** names the tools instead of cutting and pasting files, and asks for one recorded run of a recurring task.

**Also fixed:** VS Code views keep the scroll position and don't take the focus; the copied webview parts live in `sharedUi.ts`; the MCP board shows why a move was refused; the small findings.

**Choosing the lock, measured on temporary boards** (tasks reported as created, then lost):

| Writers | Before | Check only | Lock and check |
| --- | --- | --- | --- |
| 3, every ~0.05 s | 215 of 935 | 119 of 810 | 0 of 764 |
| 3, every ~0.5 s | 5 of 114 | 4 of 121 | 0 of 135 |
| 2, every ~1 s | 0 of 46 | 1 of 45 | 0 of 43 |

- A version or checksum in `config.json` has the same gap between checking and writing, and would conflict on every git merge.
- A waiting process removes a lock only when its owner is dead on the same machine, never by age. With 187 writers killed at random, those that kept running lost none of their 920 tasks.
- An older TaskPlanner does not know the lock, so the protection is complete once every process is updated.

**Later:** TASK-109 (webview scripts in real files), TASK-110 (lazy loading of Done and Rejected), TASK-111 (split `taskStore.ts` and `server.ts`), TASK-112 (Claude pane state).

**Checked** in a browser with stand-ins for VS Code and an MCP host. **Not checked:** the real VS Code, Cursor and Claude pane by hand, macOS and Linux.

---
## TASK-081: Codex: MCP tools without waiting for the directory
**Priority:** P1 | **Tags:** feature, setup, docs | **Epic:** 3.2
**Updated:** 2026-12-27 20:33

Phase C of TASK-103. The Codex plugin installed from this repository already has the MCP server and the board. The Codex directory listing has skills only.

### Why the directory has no MCP (checked 2026-12-25)
- OpenAI takes plugins with a local MCP server only from approved partners. The organization ID goes to an OpenAI representative; the pages name no public request form: https://developers.openai.com/plugins/deploy/desktop-only
- An MCP server cannot be added to an already published skills-only plugin. It takes a new submission: https://developers.openai.com/plugins/deploy/submission
- A hosted MCP server does not fit: the board is files on the user's computer.

### Part 1, ours to ship in 3.2
- The Setup menu in VS Code can write a `taskplanner` server into the project's `.codex/config.toml`, next to the `.mcp.json` it writes today. Codex reads the project file only in trusted projects. Add only our table; keep the rest of the file as it is.
- `docs/INSTALL.md` and the Codex README give the one-command install: `codex mcp add taskplanner -- npx -y @smekai/taskplanner`.
- Say who needs which: the repository plugin already carries the server, so its users should not add a second one.

### Part 2, only if OpenAI grants access
- The user asks OpenAI for local MCP access. Until then the directory package stays skills-only.
- Then: a separate package with the server, its MCP configuration, the board UI and the seven skills, with the packager, manifest and validators updated together, submitted as a new listing. Move it to its own task if it doesn't arrive before the release.

### To check while working
- Which folder Codex starts a project-configured server in. The docs don't say, so test it.
- Whether the directory skills may mention the separate server. The plugin guidelines have no explicit rule, but their rule 6.2a says a tool must not depend on another plugin or connector. Leave the public skills as they are unless that is clear.
- Two servers named `taskplanner`, one from the plugin and one from the config, in the same project.

### Done when
A clean Codex install without the repository plugin gets the tools both ways, through `.codex/config.toml` and through `codex mcp add`, and list, get, create, update, move and record_run work on the active project's board, not another one (TASK-105). Checked on Windows; say plainly what was not tested on macOS and Linux.

### Plan

- **Setup menu:** **Write .codex/config.toml** appends `[mcp_servers.taskplanner]` and keeps the rest. A file that already has the server stays as the user set it up. A file that is not valid TOML, or would not be with the table added, is left alone with a message: Codex does not start with an invalid config.
- **Decided from the parsed config (review of PR #66):** the first version looked for the table with patterns over the text. It missed a server name written with an escape and wrote a duplicate table, and it took a sample inside a multiline string for the server. `smol-toml` now parses the file before and after, bundled into the extension only.
- **Text:** the install guide and the Codex README say which install gives what, with `codex mcp add taskplanner -- npx -y @smekai/taskplanner` for all projects. The agent instructions name Codex's file. The public skills are unchanged: rule 6.2a leaves unclear whether they may mention a separate server.
- **Checked on Codex 0.163, Windows, through its app server with a throwaway `CODEX_HOME`:**
  - With the file from the Setup action and with `codex mcp add`, the published server listed, read, created, updated, moved and recorded a run on the board of the task's project, also from a subfolder.
  - Codex starts a configured server in the folder of the task, not of its own process. It ignores the file of an untrusted project.
  - The plugin and the config may both name `taskplanner`: Codex uses the one from the config, and the tools are not doubled.
  - Every kind of config the code writes in the tests loads in Codex.
- **Not checked:** macOS and Linux, a conversation with the model, and the menu item by hand in VS Code.
- **Part 2** (the server in the Codex directory) is TASK-108.

---
## TASK-105: An explicit workspace_root never opens another board
**Priority:** P1 | **Tags:** core, testing | **Epic:** 3.2
**Updated:** 2026-12-26 11:47

Phase B of TASK-103. Listed as a 3.1 follow-up in TASK-093, never filed.

When a tool gets a `workspace_root` with no `.tasks/` in it or above it, the MCP server goes on to its other candidates (environment variables, client roots, the working directory, its own folder) and opens the first board it finds. An agent can then create or move tasks in the wrong project without any warning.

**Reproduced 2026-12-25** on 3.1.18: `taskplanner_board` with `workspace_root` set to an empty temp folder, server started in this repository, returned this repository's board.

**Cause:** `candidateRoots` and `findTasksDir` in `mcp/src/server.ts` treat the explicit root as the first candidate, not as the only one.

**Fix:** with `workspace_root`, look only in that folder and its parents. If there is no board, return an error that names the folder and says how to set one up. Without `workspace_root`, nothing changes.

**Done when** every tool, reads and writes, refuses an explicit root without a board; a subfolder of a project still finds its board; tests cover both, and the smoke test covers the refusal on the packed server.

### Plan

- **Lookup** moved from `mcp/src/server.ts` to `mcp/src/boardLocation.ts`. With `workspace_root` only that folder and its parents are searched; without it the candidates and their order are the same as before.
- **Refusals:** a folder without a board gets an error that names it and says how to set one up. A folder that doesn't exist is refused too, because the walk up from a removed worktree would reach the board of the repository around it.
- **Tests:** `mcp/test/boardLocation.test.ts` (new folder, in lint and Vitest), and the smoke test calls every listed tool with a folder that has no board while the environment variable names a real one, then checks that board is unchanged. Bringing the old fallback back fails both.
- **Behaviour change:** a client that passed a wrong `workspace_root` and relied on the fallback now gets an error.

---
## TASK-104: Keep recurring run logs out of git
**Priority:** P0 | **Tags:** core, feature | **Epic:** 3.2
**Updated:** 2026-12-25 13:05

Phase A of TASK-103, the first fix of 3.2.

### Problem
`taskplanner_record_run` writes `**Last run:**` and a `### Runs` entry into `.tasks/RECURRING.md`, which is tracked by git. Every run therefore dirties the working tree, even when nothing happened. In a real project an hourly PR review task does this 24 times a day, and with `MAX_RUNS = 7` its useful history is gone after 7 hours.

### Goal
Recording a run never changes a tracked file. `RECURRING.md` holds only the task itself: title, schedule, assignee, description.

### Requirements
1. Store run data (last run and run history) per task ID in a local file under `.tasks/`, for example `.tasks/local/runs.json`.
2. Exclude it from git automatically, with no manual step: on TaskPlanner initialization, and on the first recorded run for existing boards. Suggested: a `.tasks/.gitignore` owned by TaskPlanner, so the project's root `.gitignore` stays untouched. If the file exists, add only the missing line.
3. Record every run, including those where nothing changed. No separate quiet mode is needed.
4. Due status, the `due: true` filter, `taskplanner_get`, the VS Code and MCP App boards and the band read last run and history from the local file. What they show does not change.
5. Migrate existing boards: on the first recorded run, move `**Last run:**` and `### Runs` from `RECURRING.md` into the local file without losing entries. This is the only time a run may change a tracked file. Until then, keep reading the old format.
6. Update the agent instructions, including the fallback for agents without the tools, which currently tells them to edit `**Last run:**` and `### Runs` by hand. Update the docs and the changelog too.

### Edge cases
- A missing or corrupted local file must not break the board: treat the task as never run.
- A fresh clone or another git worktree has no local history, so the task shows as due there. Accept and document this.
- Two agents recording at the same time must not lose entries.
- If the local file is already tracked by git, `.gitignore` has no effect: detect this and tell the user.

### Decided 2026-12-25
- **TASK-095 history leaves the README stats PR.** The watch rebuilt that branch from `main` on every run, so its `### Runs` never held more than one entry, and the full numbers are in `history.jsonl` beside its prompt. It records the run on the main checkout, where git ignores the file.
- **`MAX_RUNS` is 50**, since history no longer adds noise to git.

### Done when
- In a git repo with a new board, recording a run leaves `git status` clean once the setup files are committed.
- On an existing board, only the first run changes `RECURRING.md`; later runs leave `git status` clean.
- Tests cover due status, migration, a missing or corrupted file, and the `.gitignore` setup.

### Plan

- **Storage:** `.tasks/local/RUNS.md`, one line per run (`- TASK-001 — YYYY-MM-DD HH:mm — result`). The file is only ever appended to; readers show the last 50 runs of each task. Parsing and merging in `src/core/parser/runLog.ts`, the file, the `.gitignore` line and the git check in `src/core/store/runLogFile.ts`.
- **Why this file (decided with the user 2026-12-25):** markdown, like the rest of the board, instead of the JSON lines built first. `RECURRING.md` itself stays in git: ignoring it would keep old versions working, but new clones, worktrees and teammates would lose the tasks, not only their runs.
- **Why append-only (PR review):** the first version rewrote the file under a lock with a timeout. A slow writer could lose its lock and overwrite another run, and lines the reader rejected were dropped. Appending needs no lock and never removes a line.
- **`TaskStore`** holds tasks as markdown has them and merges logged runs only into what it returns, so no board write puts runs back into `RECURRING.md`. A run no longer changes `**Updated:**`.
- **Migration:** the first recorded run reads each state file anew, copies its runs to the log and replaces the file only if it has not changed meanwhile; otherwise it starts over, up to 3 times, then leaves the file for the next run. Two agents migrating at the same moment can log a moved run twice; none is lost.
- **Edges:** MCP lists show the latest 7 runs, `taskplanner_get` the last 50; `record_run` warns when git does not ignore the log (`git check-ignore`). The VS Code watcher and the Claude pane follow the file.
- **Text:** agent instructions, four skill sets, READMEs, install guide, Codex submission, changelog. The release-watch prompt records on the main checkout and works with old and new versions.
- **Checked:** every step of `release:check`, git status on new and 3.1 boards, 36 runs from 3 servers at once with none lost. Not checked by hand in VS Code, Cursor or the Claude pane.

---
## TASK-085: LinkedIn post with the TaskPlanner-in-Claude animation
**Priority:** P0 | **Tags:** docs
**Updated:** 2026-12-25 08:56

After TASK-086 (product README, install guide) and the 3.1 release with recurring tasks (epic TASK-088; it starts once TASK-093 ships 3.1). Draft a LinkedIn post announcing TaskPlanner with the animation recorded for the README (TASK-084): what it is, how it looks in Claude, and where it runs, linking to the install guide. Covers the "Announce on LinkedIn" item of TASK-076.

The user publishes the post; we hand over the text and the media file (GIF, plus MP4 if LinkedIn needs it).

### Plan

- Done: 3.1 is live and the user published the announcement on LinkedIn (reported 2026-12-24).

---
## TASK-098: Claude: ship TaskPlanner versions to Claude users (plugin directory and updates)
**Priority:** P1 | **Tags:** setup, ci
**Updated:** 2026-12-25 08:56

Getting a new version to Claude users doesn't work yet. Two problems seen while releasing 3.1.0 (2026-12-04):

**1. Anthropic's plugin directory refuses the plugin.** The portal's blocking findings (Verified-only: local MCP servers, mods, and `.js`/`.html`) mean an unverified org cannot ship the full plugin. **Approach:** ship a skills-only package from `views/claude/plugin` for the directory, and keep the full plugin (pane, band, MCP server) in `views/claude/full` for the repository marketplace. Restoring the full plugin into the directory after Verified is **TASK-100**.

**2. Installed copies don't update.** Documented in TASK-098 work already on `main`: auto-update is off for repository marketplaces; local clones need `git pull` then reload.

Done when Claude users can get the current version in a documented way, and the directory submission either passes or is replaced by a package that can.

### Plan

- Anthropic's directory gets a skills-only package from `views/claude/plugin`; the full plugin (pane, band, MCP server) lives in `views/claude/full` for the repository marketplace. Build, versions and validators treat the two folders separately.
- The portal's text check took two more fixes: TASK-101 (skill wording) and TASK-102 (no link or folder path in the manifest).
- The install guide explains how to turn on updates for the repository marketplace.
- **Confirmed:** the daily watch shows 3.1.18 in the directory, dated 2026-12-13.
- **Follow-ups:** the full plugin in the directory after Verified (TASK-100); README and install guide still say "not listed yet" (TASK-106).

---
