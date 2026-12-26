# Done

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
