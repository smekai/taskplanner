# Next

## TASK-107: Architecture review of the whole solution, and code cleanup
**Priority:** P1 | **Tags:** core, refactor | **Epic:** 3.2
**Updated:** 2026-12-25 13:05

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
- **A write from an open store loses other people's edits.** Reproduced on 2026-12-25: a store reads `NEXT.md`, someone else renames one task there and adds another, then the store updates a third task. The rename and the new task disappear. `TaskStore.commit` serializes the tasks it holds in memory over the file it has just read. The MCP server opens the board anew on every call and VS Code reloads on file changes, so the window is short, but nothing closes it. TASK-104 fixed this for moving run history only (`FileStore.replaceIfUnchanged`). TASK-064, which changes how a state file is written, comes first and touches the same code.

### Done when
- The user has seen the findings and chosen what to fix.
- The chosen findings are fixed, and `npm run release:check` passes.
- The rest has tasks.

---
## TASK-096: Type the Claude mod kit test so lint has no warnings
**Priority:** P3 | **Tags:** testing, refactor | **Epic:** 3.2
**Updated:** 2026-12-25 08:56

Deferred from the TASK-094 quality pass. `views/claude/mod/test/pane.test.ts` has the only two lint warnings in the repo (`@typescript-eslint/no-explicit-any` on the mod kit's `on` and `$`). The kit's types live in a gitignored folder, so the file is not typechecked either.

Give the kit a small local type for what the test uses (mount, press, the engine handle) and drop the `any`s. Done looks like: `npm run lint` reports 0 warnings and `npm run validate:claude-plugin` still passes.

---
## TASK-062: Run the published-artifact smoke test under Vitest instead of a hand-rolled script
**Priority:** P3 | **Tags:** testing | **Epic:** 3.2
**Updated:** 2026-12-25 13:06

**Decision for 3.2 (TASK-103, phase F): option 1 together with option 3.** A separate Vitest project, with the SDK's client instead of the hand-rolled one.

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
## TASK-064: Write only the part of a state file that changed
**Priority:** P2 | **Tags:** core | **Epic:** 3.2
**Updated:** 2026-12-25 08:57

**3.2 scope (TASK-103, phase D): part 2 only**, appending a new section. Part 3 stays out: it changes the order of tasks on every edit and needs its own decision. When part 2 ships, move part 3 to its own task or drop it.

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
## TASK-081: Codex: MCP tools without waiting for the directory
**Priority:** P1 | **Tags:** feature, setup, docs | **Epic:** 3.2
**Updated:** 2026-12-25 08:56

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

---
## TASK-105: An explicit workspace_root never opens another board
**Priority:** P1 | **Tags:** core, testing | **Epic:** 3.2
**Updated:** 2026-12-25 08:56

Phase B of TASK-103. Listed as a 3.1 follow-up in TASK-093, never filed.

When a tool gets a `workspace_root` with no `.tasks/` in it or above it, the MCP server goes on to its other candidates (environment variables, client roots, the working directory, its own folder) and opens the first board it finds. An agent can then create or move tasks in the wrong project without any warning.

**Reproduced 2026-12-25** on 3.1.18: `taskplanner_board` with `workspace_root` set to an empty temp folder, server started in this repository, returned this repository's board.

**Cause:** `candidateRoots` and `findTasksDir` in `mcp/src/server.ts` treat the explicit root as the first candidate, not as the only one.

**Fix:** with `workspace_root`, look only in that folder and its parents. If there is no board, return an error that names the folder and says how to set one up. Without `workspace_root`, nothing changes.

**Done when** every tool, reads and writes, refuses an explicit root without a board; a subfolder of a project still finds its board; tests cover both, and the smoke test covers the refusal on the packed server.

---
