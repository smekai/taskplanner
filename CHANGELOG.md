# Changelog

All notable changes to **TaskPlanner** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

- For contributors: the code standard checks no longer join two call chains that only share a name, they find broken reference links in the guides, and they never open an ignored folder (TASK-119).

## [3.2.0] - 2026-12-31

TaskPlanner 3.2: several agents on one board. Claude, Codex, Cursor and VS Code can work on the same board at the same time: changes to different tasks, or to different fields of one task, no longer undo each other. A tool that is given a project never opens another project's board. Runs of recurring tasks no longer change files in git. Codex users can add the MCP tools with one command. TaskPlanner is also in Anthropic's plugin directory now, as a skills-only package.

**Update TaskPlanner in every tool you use on a board.** Older versions don't know the lock that keeps parallel changes apart, and don't see the new run history.

- Several agents, VS Code and an editor can change one board at the same time. Before, a change could undo one made a moment earlier, and under heavy use `config.json` could fall back to the defaults, with another ID prefix. TaskPlanner now takes a short lock (`.tasks/.write-lock`) and checks that nobody edited the file in between. The lock doesn't merge text: when two agents replace the same field, the last one wins. Recording a run only adds a line to the history and needs no lock. Update every place you run TaskPlanner in: an older version does not know the lock (TASK-107).
- Nothing disappears from the board by accident: auto-fixing duplicate IDs deletes only the extra copies, a task that is reopened and finished again is archived again, and a new task never gets an ID that is in use, even after a git merge brings back a lower counter. A `config.json` that cannot be read stops the change with a message instead of being replaced (TASK-107).
- In VS Code, a change that cannot be saved is reported and your text stays in the form. Editing a task saves only the fields you changed, so it no longer writes old values over an agent's work. The board and the list keep their scroll position when the board changes (TASK-107).
- Recurring tasks follow the same rule everywhere: only a task with a schedule goes to Recurring, and it does not go to In Progress or Done. **Build with AI** asks for one recorded run of a recurring task, and tells agents to use the TaskPlanner tools instead of editing the files (TASK-107).
- MCP tools: `taskplanner_list` also searches tags, `waiting_until` has to be a date, and the board in MCP hosts says why a move was refused (TASK-107).
- Recording a run of a recurring task no longer changes a file in git. The last run and the history live in `.tasks/local/RUNS.md`, which TaskPlanner keeps out of git through `.tasks/.gitignore`, and each task shows its last 50 runs instead of 7. Existing boards move their history there with the first run recorded after the update, the only run that changes `RECURRING.md`. The history belongs to one working copy: a fresh clone or another worktree starts without it and shows recurring tasks as due. Update TaskPlanner in every tool you use on the board, because an older version doesn't see the new history (TASK-104).
- When a TaskPlanner tool gets a `workspace_root` without a board, it now fails and says how to set one up. Before, it opened the first board it found elsewhere, so an agent could read or change tasks of the wrong project (TASK-105).
- Codex users can get the MCP tools without the plugin from this repository, for example next to the skills-only plugin from the Codex directory: with one command, `codex mcp add taskplanner -- npx -y @smekai/taskplanner`, or per project with the new **Write .codex/config.toml** in the Setup menu. The install guide says which one you need (TASK-081).
- Done and Rejected are read together with the other states. A section there that cannot be read is reported at once, and filtering the VS Code task list by Done shows its tasks instead of "No tasks" (TASK-113).
- Anthropic's Claude plugin directory gets a skills-only package from `views/claude/plugin`; the full plugin (board pane, band, MCP server) moves to `views/claude/full` for the repository marketplace, until the organization is Verified (TASK-098, follow-up TASK-100).
- In the Claude directory package, setting up or updating a board now writes only inside `.tasks/`: no agent instructions or README attribution. It records its own `boardSkillsVersion`, so the full setup elsewhere still refreshes those files. The package carries no links or install wording. Agent instructions, the board pane and the band still come with the full plugin from this repository's marketplace (TASK-101).
- The Claude directory package's manifest holds no link and no folder path, which is what the portal's text check refused after the last fix; the static check now scans the whole manifest (TASK-102).
- The MCP server and the board in MCP hosts are less than half their size (server 514 KB → 253 KB, board 409 KB → 211 KB), in the npm package and every plugin: they no longer carry zod's error messages in other languages or zod 3 support that TaskPlanner never used (TASK-098).
- The Claude board pane's mod is written in the form the directory checks, and its README says exactly what the mod reads, calls and sends. The install guide explains how to turn on updates for the Claude plugin, which Claude Code leaves off for repository marketplaces (TASK-098).
- Agent instructions no longer point at folders that were removed, and `npm run check` typechecks, lints and tests before a change is called done (TASK-114).
- For contributors: the code standard and its checks can be copied into another repository. `scripts/code-standard/` reads folders and exceptions from `code-standard.json`, and old findings can be frozen in a list that only shrinks (TASK-119).
- Every pull request now installs the packed npm package on Linux and tests the MCP server in it, so a broken package is caught before a release (TASK-062).

## [3.1.0] - 2026-11-27

TaskPlanner 3.1: recurring tasks. Work that never finishes, such as a daily check, now lives on the board in a new **Recurring** state with a cron schedule in UTC, its last run and its last 7 results. The Claude pane, the board in MCP hosts and the VS Code views show what is due, and agents record each run with the new `taskplanner_record_run` tool. TaskPlanner doesn't run the schedule itself: a scheduler you already have (a Claude scheduled task, cron, CI) does. Also in this release: the Claude Code band can be closed for good, the Claude pane leaves its writes to your permission rules, a smaller MCP server and a new README with an install guide per host.

- The README, the install guide, each plugin's README and the VS Code Marketplace page explain recurring tasks: the schedule is in UTC, and a scheduler, not TaskPlanner, starts each run (TASK-093).
- Grouping the VS Code task list by Date puts each day in one group; it used to make a group per minute (TASK-094).
- Recurring tasks show up in every view. The Claude pane marks due tasks on their card and in the tab count ("Recurring 2 · 1 due"), shows the schedule, last run and run history in the task, and its Start button asks Claude to run the task and record the result instead of moving it through In Progress. The band adds how many recurring tasks are due. The board in MCP hosts and the VS Code kanban and task list mark due tasks and show the schedule; the VS Code task view edits the schedule and refuses one that is not cron. Agent instructions and skills explain recurring tasks and `taskplanner_record_run`, and setup creates the Recurring state (TASK-090).
- MCP tools handle recurring tasks. `taskplanner_create` and `taskplanner_update` take a `repeats` cron schedule (UTC); an invalid one is refused with the expected format, and a new recurring task goes to the Recurring state. The new `taskplanner_record_run` tool records each run with a one-line result. `taskplanner_list` with `due: true` returns the recurring tasks to do now. Task output and the board overview show the schedule, the last run, the run history and whether it is due. A hand-edited schedule that is not cron is reported as a board warning instead of leaving the task silently never due (TASK-089).
- Boards have a new **Recurring** state for work that never finishes, such as a daily check. A recurring task has a cron schedule in UTC (`**Repeats:** 0 7 * * *`), the time of its last run, and a `### Runs` list of its last 7 results. The board can tell when one is due. Existing boards gain the state once; if you remove it, it stays removed. Showing and recording runs from MCP tools and views comes in the next 3.1 changes (TASK-087).
- The README is a short product page, and installing on each host is in a separate install guide. It says plainly that the Claude and Cursor plugins aren't in their official marketplaces yet and gives the working alternative for each. The VS Code Marketplace and Open VSX pages show an extension-specific README (TASK-086).
- The README opens with an animation of the board in Claude Desktop, explains how to install TaskPlanner in Claude Code and Desktop, Codex, Cursor, VS Code and any MCP host, and shows versions and usage per store (TASK-084).
- In Claude Code the *TaskPlanner · no board here* band has a close button. It asks once more, then never shows the band in that folder again; the board pane still offers setup. You can also ask Claude to hide the band or bring it back (TASK-083).
- The Codex README distinguishes the repository plugin's seven MCP tools and board UI from the public skills-only upload, including their different runtime requirements (TASK-082).
- The Codex plugin upload now includes the support and website URLs, so OpenAI's plugin dashboard accepts it instead of reporting "Support URL is required" (TASK-080).
- The MCP server bundle no longer includes the JSON Schema validator ajv, which it never used: the SDK needs it only for elicitation. The bundle is 134 KB smaller and contains no runtime code generation. Tools behave as before in every host (TASK-079).
- The Claude plugin README describes each hook of the board pane and the third-party code inside its bundles (TASK-079).

### Changed

- The Claude Code board pane no longer approves its own moves and creates, which Anthropic's plugin directory requires. Your permission rules decide: without a rule, Claude Code asks on each move or create from the pane, and auto mode may refuse them. The plugin README gives the `permissions.allow` rule that lets the pane write without a prompt (TASK-079).

### Fixed

- The board pane's buttons keep working when the plugin is installed from a marketplace other than `smekai/taskplanner`, such as Anthropic's directory (TASK-079).

### Added

- The Claude plugin has a listing icon, and its README lists everything the pane reads, calls and sends (TASK-079).

## [3.0.13] - 2026-11-04

- The Codex plugin and the README heading are called **TaskPlanner** as well; 3.0.12 renamed only the extension, and they still said *Task Plan AI* (TASK-076).
- The Codex directory listing fits OpenAI's limits: the short description is at most 30 characters, and the release notes describe 3.0 (TASK-076).

## [3.0.12] - 2026-11-03

TaskPlanner 3.0: the Claude Code band always shows what to work on next, one folder per host on a shared core, a smaller MCP surface and the known defects fixed.

- The extension is called **TaskPlanner** again in the marketplaces, the activity bar and its views, instead of *Task → Plan → AI*. Its ID stays `refined.taskplanner`, so installs update in place (TASK-076).
- The **Initialize Project** and **Setup** buttons in the empty task list did nothing: the webview's script policy blocked their inline handlers. They work again (TASK-076).

### Upgrading from 2.x

- Your `.tasks/` files and `config.json` need no change.
- Update the plugin where you use it. In Claude Code, run `/plugin update` or use **Plugins** in the Desktop app. In Cursor and Codex, update it from their plugin list. It keeps its name, so nothing needs reinstalling.
- Then ask the agent to update TaskPlanner, or run the `update-taskplanner` skill. It refreshes the managed instruction blocks, and for 3.0 it checks two things:
  - **A duplicate MCP server.** A project `.mcp.json` that runs `npx @smekai/taskplanner` next to the installed plugin makes Claude see the tools twice; the skill offers to remove that entry.
  - **The removed `taskplanner_board_data` tool.** It lists any remaining mentions and suggests `taskplanner_board` or `taskplanner_board_visual` instead.
- Without a plugin, a `.mcp.json` entry for `@smekai/taskplanner` keeps working and picks up 3.0 from npm.

### Added

- The Claude Code band above the prompt no longer goes blank when nothing is in progress: it shows the highest-priority Next task, or Backlog task when Next is empty, with a **Start** button. In a folder without a board, the band and the pane offer **Set up**, so a freshly installed plugin shows itself (TASK-072).

### Fixed

- The VS Code extension package no longer includes repository configuration that leaked into it, such as a local `.claude/settings.local.json`, `.github/`, agent instruction files and test configs (TASK-073).
- A move that failed halfway could lose the task: it was already gone from its old state when writing the new one failed (seen on Windows as `EPERM`). The new state is now written first, each write uses its own temporary file, and a rename Windows refuses while the file is held open is retried (TASK-075).
- Creating a task through the MCP server reads only the state it goes into again, so an unreadable file elsewhere on the board no longer blocks it (TASK-075).
- The Claude Code band names the state of the task it suggests: a Backlog task reads *Backlog · …*, not *Next · …* (TASK-077).
- A build whose MCP board failed to compile now fails, instead of shipping the previous board in every plugin (TASK-077).
- A state file whose content would not change is no longer rewritten, and a failed write no longer leaves a `.tmp` file in `.tasks/` (TASK-077).

### Changed

- Repository layout: one folder per harness on a shared core. Paths moved: `mcp/` for the MCP server and npm package, and `views/vscode`, `views/mcp-app`, `views/claude`, `views/cursor`, `views/codex`. The Claude Code, Cursor and Codex plugins are now separate folders, each with its own skills. Behaviour is unchanged, and installed plugins keep their name (TASK-073).

### Removed

- **Breaking for direct MCP callers:** the `taskplanner_board_data` tool is gone. It returned the same board as `taskplanner_board_visual`, which now takes its `query`, `include_completed` and `limit` and is what the board app refreshes through. Agents use `taskplanner_board` for an overview (TASK-074).

## [2.5.1] - 2026-10-16

### Changed

- Version bump only, with no change in behaviour, so a plugin installed or uploaded at 2.5.0 is replaced by the released build (TASK-070).

## [2.5.0] - 2026-10-15

### Added

- TaskPlanner is now a Claude Code plugin: `/plugin install taskplanner --marketplace smekai/taskplanner`. Then `/taskplanner:board` (or `/taskboard`) opens a live board pane in the Claude Desktop Code tab and the terminal. From it you can browse tasks per state, move them to another state, create new ones, start one with Claude, or draft an edit in the prompt. A band above the prompt shows the task in progress (TASK-070).
- A shared `board` skill shows the board in Cursor and Codex as well (TASK-070).
- The MCP server also finds the project from `CLAUDE_PROJECT_DIR`, so a server Claude Code starts for the plugin resolves the workspace without `workspace_root` (TASK-070).

- `openBoard(tasksDir, { initialize })` and `boardExists` open or create a board in one call, defaulting to a read that does not rewrite the owner's `config.json`. The MCP server now uses it too (TASK-069).
- `TaskStore.findTaskByAttribute` finds a task by an attribute a consumer wrote, and `TaskStore.knownTaskIds` answers whether an id is spent across the board **and** the archive (TASK-069).
- `renderWorkLogEntry` and `FileStore.prependWorkLogEntry` write a work-log entry in the shape the generated instructions have always described (TASK-069).
- `renderBoardDigest` renders a board as text for an agent; `taskplanner_board` now uses it instead of its own copy (TASK-069).

- `endsTaskSection(text)` is exported, so a consumer can ask whether text would end a task section instead of copying the serializer's rule (TASK-067).
- `ConfigManager.isConfigUnreadable()` distinguishes a `config.json` nobody could read from one that was merely migrated, so a consumer can refuse to write defaults over it (TASK-067).

### Fixed

- `npm run package` writes the `.vsix` again: the build no longer deletes the packaged release artifacts under `dist/vscode/` and `dist/codex/` while clearing its own output (TASK-068).
- The published package no longer ships type declarations for modules that were deleted, because the build now clears its output directories first (TASK-067).
- `reloadFromDisk()` no longer keeps reporting a config as unreadable after the file it could not read is gone; a reload with no `config.json` now means the same as a load with none (TASK-067).

### Security

- Dependency audit is clean again: `js-yaml` 4.3.2 (dev-only, GHSA-2883-xcg3-v3hh) and `qs` 6.16.0 (GHSA-x5fp-wj9c-mxmx, GHSA-4mjr-xmp4-gh2g) (TASK-066).

## [2.4.0] - 2026-09-21

### Added

- MCP read tools report parse **errors** and **warnings** (with raw text for unread sections); unknown `**Key:**` attributes round-trip; `parseTasks` returns `segments` and `serializeBoard` is its inverse; `taskIdsIn` exported (TASK-063).

### Changed

- Generated agent instructions are shorter — same tools and workflow, less repeated prose (TASK-065).
- This repository sets `archiveDoneAfterDays: 14` and archives older Done / Work Log under `.tasks/archive/` (TASK-065).
- Allocate task IDs from persisted `nextId` without routine board/archive scans (TASK-061).

### Fixed

- Misspelled priorities are reported instead of becoming P4; board writes preserve unread prose, CRLF, and BOM; single-line fields cannot smuggle a second task; moves write both files or neither (TASK-063).
- CRLF boards parse correctly; MCP reads no longer rewrite `config.json` (TASK-060).

### Removed

- Unused webview message contract and never-posted `ready` handlers (TASK-065).
- Duplicate/obsolete parser tests subsumed by round-trip invariants (TASK-065).

## [2.3.0] - 2026-08-28

### Added

- Completed tasks can be archived out of DONE.md. Set **archiveDoneAfterDays** in .tasks/config.json and anything older moves into dated files under .tasks/archive/, so the board file stays a working document instead of growing without limit. Archiving is off until you set it, archived files stay plain markdown you can grep, and task IDs are never reissued for archived work. Run it on demand from the Setup menu. WORK_LOG.md is archived on the same schedule, since it grows one entry per completed task and had no story of its own (TASK-053).
- Tasks can declare **Waiting until: YYYY-MM-DD** for work blocked on something outside the repository — an external quota, a third-party release. The MCP tools mark such tasks and the generated instructions tell agents to skip them whatever their priority, so a compliant agent no longer picks up a P0 it cannot start. Set it through `taskplanner_create` or `taskplanner_update` (TASK-052).
- This repository now ships a `.mcp.json`, so agents working on TaskPlanner itself use the TaskPlanner tools rather than hand-editing the task board (TASK-056).

### Changed

- Completed tasks and work-log entries archive into **one file per year** — `DONE-2026.md`, `WORK_LOG-2026.md` — instead of half-year buckets. Both kinds of archive now derive their file name and heading from the same place (TASK-058).

- **Waiting until** dates are now compared in UTC, matching the **Updated** stamps written into the same files. Previously the two used different calendars, so near midnight a task could be judged startable on one day and not the other depending on the contributor's timezone (TASK-057).
- A **Waiting until** value with text after the date, such as `2026-09-03 soon`, is no longer accepted. Only `YYYY-MM-DD` and `YYYY-MM-DD HH:MM` parse; anything else leaves the task visible rather than hiding it on a value nobody can read (TASK-057).
- Work-log entries whose heading carries an impossible date archive into `WORK_LOG-undated.md`, the same way undated tasks go to `DONE-undated.md` (TASK-057).
- **Library API:** `isWaiting`'s second argument is now a `Date` rather than a `YYYY-MM-DD` string, and `parseTimestamp` and `daysSince` are exported from `@smekai/taskplanner`. Date handling is one parser and two formatters; every function takes a `Date` and strings appear only at the boundaries (TASK-057).

### Fixed

- Archiving no longer rewrites an archive file it could not fully parse. A file holding a malformed heading or hand-written prose kept only the newly archived task; new sections are now appended to the raw text, so anything already in the file survives (TASK-058).
- An interrupted archive run no longer duplicates work. The archive is written before DONE.md, so a failure in between left a task in both; appends now skip task IDs already in the target file, and every board write goes through a temp file and rename (TASK-058).
- `**Updated:** 2026-08-27 12:99` no longer parses as 13:39, and years `0000`–`0099` no longer land 1900 years off. A timestamp must survive a full round-trip — year, month, day, hour and minute — or it is treated as absent (TASK-058).

- A malformed `.tasks/config.json` no longer breaks TaskPlanner. States given in the wrong shape are repaired from the defaults where the name is recognised, unparseable JSON falls back to defaults, and loading reports what it had to ignore instead of throwing — previously a `states` list of plain strings crashed on `path.join`, which took down MCP tool calls as well as the views. Problems are written to the **TaskPlanner** output channel with a warning, so defaults are never applied silently (TASK-036).

## [2.2.0] - 2026-08-27

### Added

- The MCP server is now published to npm as `@smekai/taskplanner`, so agent hosts outside a VS Code or Cursor install can depend on it instead of pointing at an extension path. Same server as the editor plugin, built from the same sources; spawn it as `node <require.resolve('@smekai/taskplanner/mcp-server')>` and point it at a repository with `TASKPLANNER_WORKSPACE_ROOT` or the `workspace_root` tool input (TASK-046).
- `@smekai/taskplanner` also ships the task board as a library, with TypeScript declarations: `import { parseTasks, TaskStore } from '@smekai/taskplanner'` reads and edits a board directly, with no subprocess and no MCP round-trip. Use it when your own code is the caller; use the MCP server when a model is (TASK-047).
- **Initialize** can now write a repository-level `.mcp.json`, so agents in hosts that read it — Claude Code among them — reach the TaskPlanner tools instead of editing the task markdown by hand. It asks first and remembers the answer, since the file tells an agent what to execute; the Setup menu writes it later if you decline. An existing `.mcp.json` is merged, not replaced, and one that cannot be parsed is left alone (TASK-054).
- Tasks can be grouped by **epic** in the sidebar task list, and `epic` can now be set through `taskplanner_create` and `taskplanner_update`. The field parsed and serialized before but no agent could write it and nothing could group by it, so projects encoded milestones in tags and prose instead. Tasks without an epic collect under a visible "No epic" group (TASK-051).

### Changed

- Generated agent instructions (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`) now name TaskPlanner's MCP tools and tell agents to prefer them over editing the task markdown by hand — which the instructions previously prescribed, leaving agents to cut-and-paste task sections and hand-maintain `nextId`. Hand-editing remains documented as the fallback for hosts that do not expose the tools (TASK-048).
- Generated instructions now say that task order within a file carries no meaning and must never be rewritten to match priority (TASK-050).
- `npm run smoke:mcp-server` now packs and installs the published npm package before exercising it, instead of testing the extension's own bundle (TASK-046).
- The MCP server moved from the package root to the `@smekai/taskplanner/mcp-server` subpath, so the package's main entry is the library and importing it no longer starts a server. Spawn it as `node <require.resolve('@smekai/taskplanner/mcp-server')>` (TASK-047).

### Fixed

- Setting `"aiPlanRequired": false` now genuinely turns planning off. The generated instructions kept a bullet under "Mandatory checklist (do not skip)" that still required a `### Plan` before coding and pointed the reader back at the config file, so agents wrote plans in projects that had switched them off (TASK-049).
- The packaged extension no longer ships build sourcemaps. A stale 814 kB map from an earlier dev build had been committed alongside the bundled MCP server and rode into every VSIX, as did the extension's own map; production builds now clear both, so a release packaged after a `npm run watch` session cannot inherit them (TASK-055).

### Removed

- `sortBy` is gone from `.tasks/config.json`. It was never read — sort order is a view setting and lives in `taskplanner.sortBy` — but sitting beside `insertPosition` it read as a promise about file layout, and agents reordered task files to satisfy it. Existing configs are migrated to schema version 3 on load, which strips the key and leaves everything else alone (TASK-050).

## [2.1.4] - 2026-08-03

- Tag filter, labeled task ID in detail view, stable priority→ID sort (TASK-043–045).

## [2.1.2] - 2026-07-24

- Plan-first Implement with AI; restored checkmark Activity Bar icon (TASK-041–042).

## [2.1.1] - 2026-07-22

- Graphite branding, local plugin testing path, Codex skills packaging fixes.

## [2.0.1] - 2026-07-21

- Every commit must carry a synchronized patch version bump.

## [2.0.0] - 2026-07-21

- MIT license; version-aware project sync and skills; Node 24; Codex workspace_root (TASK-039–040).

## [1.8.0] - 2026-07-20

- Codex plugin, WORK_LOG, MCP Apps board, ID reconcile on create, core cleanup (TASK-020, 033–038).

## [1.4.2] - 2026-04-09

- Bundled Cursor plugin; deferred Done/Rejected load; Task → Plan → AI naming (TASK-024).

## [1.3.0] - 2026-04-02

- AI onboarding, list DnD, parse warnings, Implement with AI providers, changelog (TASK-017, 026, 029–032).

## [1.2.0] - 2026-03-22

- Kanban search, plan persistence, version bump hook, column restructure (TASK-016, 018, 022, 025, 028).

## [1.1.0] - 2026-03-20

- Filtered list, assignee/updated, grouping, duplicate fix, save closes form (TASK-013–015, 027).

## [1.0.0] - 2026-03-18

- Initial release: parser, kanban, list, AI instructions, setup, example board (TASK-001–012).
