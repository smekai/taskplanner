# In Progress

## TASK-107: Architecture review of the whole solution, and code cleanup
**Priority:** P1 | **Tags:** core, refactor | **Epic:** 3.2
**Updated:** 2026-12-27 20:43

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

Review done on 2026-12-27, read-only, on the head of PR #67. Waiting for the user to pick. "Reproduced" means run against temporary boards; "read" means found in the code only. Effort: S, M, L.

**Baseline:** 609 tests, 0 lint errors, 2 warnings. Bundles: extension 170,112 bytes, MCP server 246,182 (the directory limit is 262,144), Claude mod 69,452.

**Answers to the architecture questions**
- The layering holds: harnesses import only core and themselves, and the parser, serializer, dates and cron are in good shape. Most rules about tasks are in core; the exceptions are 8 and 13.
- Changing a board is not safe with several writers. This is the main finding (1, 2, 5).

**Group 1: fix before 3.2 (wrong or lost data)**
1. **A3 `src/core/store/taskStore.ts:408`: parallel writes lose tasks.** Reproduced with separate processes creating tasks at random times: 3 agents with a write every ~0.5 s each lost 5 of 114, every ~50 ms lost 215 of 935, 2 agents every ~1 s lost 0 of 46. Every lost task was reported as created. Fix: each change re-reads the files, applies itself and writes, under a lock between TaskPlanner processes that only its owner releases; for editors, which take no lock, write only if the file is unchanged, else retry. M–L
2. **`src/core/config/configManager.ts:188`: `config.json` can be replaced by defaults.** It is not written atomically, and an empty file is read as "no settings" without a warning. Reproduced: in the 50 ms run the prefix went from ISO to TASK, and 691 tasks got the wrong prefix. Custom states would go the same way. A file with a byte order mark, which PowerShell 5 writes, also falls back to defaults, with a warning; the Claude pane reads it fine. Fix: atomic write, an empty file counts as unreadable, accept the mark. S
3. **`src/core/store/taskStore.ts:617`: Auto-fix duplicates can delete an unrelated task.** Reproduced: it removes by position, so a task added while the prompt is open shifts the positions. Fix: find the conflicts again when the user presses the button. S
4. **`src/core/store/taskStore.ts:268` and `:306`: archiving drops data.** Reproduced: a task reopened and finished again after it was archived, and a second work log entry for the same task, are removed and written nowhere. This board lost no work log entry (all 61 headings in git history are present). S
5. **`mcp/src/server.ts:417` and the Setup toggles: duplicate IDs.** Reproduced: create trusts `nextId` and looks only at the target state, so a counter that went back (a git merge, or a VS Code Setup toggle that saves an old copy of the config) gives out used IDs. Fix: take the floor from all states with `getMaxTaskIdNumber`, which only tests call today; re-read the config before saving a setting; let VS Code notice changes to `config.json`. S–M
6. **`views/vscode/.../taskListPanel.ts:98`, `kanbanPanel.ts:89`: failed changes are silent.** Read: nothing catches an error from the store, and the form is already marked as saved. A description with a `---` line is lost that way. S
7. **`views/vscode/.../taskDetailHtml.ts:131`: the task form overwrites an agent's work.** Read: any edit sends every field as it was when the form opened. Fix: send only the changed fields. S
8. **A3: recurring rules hold only on create.** Reproduced: a task without a schedule moves to Recurring, and a recurring task moves to Done. Read: the kanban "+" on Recurring creates a task without a schedule, which MCP refuses. Fix: one rule in core for create and move, and no such choice in any view. M
9. **`views/vscode/src/ai/promptComposer.ts:44`: "Build with AI" contradicts our own instructions.** Read: it tells agents to cut and paste task files by hand, and to move a recurring task to Done. S

**Group 2: worth it now**
10. **A9: VS Code views lose the scroll position on every change.** Read: the page is rebuilt, and with a search active it also takes the focus, so an agent at work makes the board jump. M
11. **Duplication inside `views/vscode`:** the warning banner's styles and click handlers, the popup menus and the sort options exist in 2–3 copies. M
12. **`views/mcp-app/board/board.ts:283`: a refused move shows nothing.** Read: `isError` is ignored. S
13. **Small ones, together. S–M**
    - `taskplanner_list` has its own search and misses tags; core's covers them. The "not found" answer is copied.
    - `waiting_until` accepts any text ("next week") and then never waits.
    - A description with a `### Plan` heading merges into the plan.
    - The Claude pane does not refresh right after `taskplanner_record_run`.
    - State names go into the VS Code pages unescaped.
    - `extensionConfig.ts` and `implementWithAi.ts` import each other; the schema version is written twice.
    - The `code-quality` skill says `noUncheckedIndexedAccess` is off; it is on.

**Group 3: later, as their own tasks**
14. **Webviews of 870, 809 and 547 lines:** move their scripts and styles out of strings into real files, as `views/mcp-app` does, so types and lint cover them. The panels have no tests. L
15. **Lazy loading of Done and Rejected** saves 3.4 ms on a 340 KB file (7.6 against 4.2), VS Code loads everything on each change anyway, and it runs through the whole store. Removing it touches the public API (`isDeferredStateName`). M
16. **Split `taskStore.ts` (681 lines)** into reading, changing and archiving, after 1 and 15; **`server.ts` (724)** by tool. M each
17. **`views/claude/mod/src/register.ts`:** 28 module variables hold the pane's state; one state object would do. M

**Suggested:** groups 1 and 2 in 3.2, each fix with a test that fails without it; group 3 as Backlog tasks.

---
