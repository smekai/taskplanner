# Installing and using TaskPlanner

TaskPlanner runs in several tools at once, all on the same `.tasks/` folder, so a team can mix them. When you update, update it in every tool you use on a board: 3.2 keeps parallel changes apart with a lock that older versions don't know. Pick yours:

- [Claude Code and Claude Desktop](#claude-code-and-claude-desktop)
- [Cursor](#cursor)
- [Codex](#codex)
- [VS Code](#vs-code)
- [Any MCP host](#any-mcp-host)

Then see [First steps](#first-steps), and [Task format and agent workflow](#task-format-and-agent-workflow) for how the files look.

## Claude Code and Claude Desktop

Two installs; pick one so skills are not duplicated:

| Install | What you get |
| --- | --- |
| **[Anthropic's plugin directory](https://claude.ai/customize/plugins/id/54eb9a53-82a1-4439-9a96-4142430ee62c%40anthropic-plugin-directory?via=directory)** | Skills only — read, create, move and plan tasks in `.tasks/` |
| **This repository's marketplace** (recommended) | Full plugin — MCP tools, `/taskplanner:board` pane, and a band above the prompt |

### Full plugin (recommended)

In a Claude Code session:

```
/plugin marketplace add smekai/taskplanner
/plugin install taskplanner@refined-taskplanner
```

Or from a shell, in one step:

```bash
claude plugin install taskplanner --marketplace smekai/taskplanner
```

In the **Claude Desktop** app: click **+** next to the prompt box, then **Plugins → Add marketplace**, enter `smekai/taskplanner`, and add **taskplanner**. A plugin installed at user scope also loads in the Desktop Code tab.

**Updates.** Claude Code doesn't auto-update a marketplace added this way, so turn it on once: run `/plugin`, open **Marketplaces**, select `refined-taskplanner` and turn auto-update on. Or update by hand with `claude plugin marketplace update refined-taskplanner` and then `claude plugin update taskplanner@refined-taskplanner`, and run `/reload-plugins` or start a new session. A marketplace added from a local clone runs the plugin in place from that clone, so update the clone instead (`git -C /path/to/taskplanner pull`) and reload; its marketplace file points to `views/claude/full`, and `claude plugin list` shows the folder in use under `readFromFolder`. Cursor also loads plugins installed in Claude Code, so an outdated Claude install gives Cursor an outdated TaskPlanner server.

Then, in any project, ask Claude to *set up TaskPlanner*, or open the board with `/taskboard`. You get:

- **MCP tools** to list, create, move and update tasks, and **skills** for the workflow (next task, continue task, initialize, update)
- **A board pane** beside the transcript, with a list per state, task details, **Start with Claude** and a new-task form
- **A band above the prompt** that names the task in progress, or the next one to pick

The pane and the band are a Claude Code *mod*, an API Anthropic marks as early access. They need Claude Code 2.1.287 or later in the terminal, or 2.1.286 or later in the Desktop Code tab. Details, limits, permissions and everything the mod reads and sends: [`views/claude/full/README.md`](../views/claude/full/README.md).

### Directory package (skills only)

[Anthropic's plugin directory](https://claude.ai/customize/plugins/id/54eb9a53-82a1-4439-9a96-4142430ee62c%40anthropic-plugin-directory?via=directory) lists TaskPlanner as skills only, without the board pane, the band and the MCP server. For those, install the full plugin above instead. The skills operate on `.tasks/` files directly. Package README: [`views/claude/plugin/README.md`](../views/claude/plugin/README.md).

## Cursor

> **Not in the Cursor Marketplace yet.** Use one of the two ways below.

**A. Through the extension (easiest).** Install **TaskPlanner** from the Extensions view; Cursor pulls it from [Open VSX](https://open-vsx.org/extension/refined/taskplanner). The extension adds the sidebar, the Kanban board and the setup menu, and registers the bundled Cursor plugin: MCP tools, skills, a workflow rule, slash commands and an inline board in Agent chat.

**B. Manually, from this repository.** The plugin's built files are committed, so no build is needed. Clone the repository once:

```bash
git clone https://github.com/smekai/taskplanner
```

Then, from the folder that holds the clone, replace Cursor's local copy of the plugin with `views/cursor`. The same commands install and update: they delete the old copy first, because copying onto an existing folder would nest the new files inside it and leave the old ones active.

```powershell
$target = "$env:USERPROFILE\.cursor\plugins\local\taskplanner"
if (Test-Path $target) { Remove-Item -Recurse -Force $target }
New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
Copy-Item -Recurse taskplanner\views\cursor $target
```

```bash
rm -rf ~/.cursor/plugins/local/taskplanner
mkdir -p ~/.cursor/plugins/local
cp -R taskplanner/views/cursor ~/.cursor/plugins/local/taskplanner
```

Then restart Cursor (or run **Developer: Reload Window**), open **Customize**, and check that the TaskPlanner MCP server, skills, the `taskplanner-workflow` rule and the `/list-tasks`, `/next-task`, `/continue-task` commands are there. To update later, run `git -C taskplanner pull`, then the replace commands above again. More: [`views/cursor/README.md`](../views/cursor/README.md).

## Codex

Pick one. They all work on the same `.tasks/` files.

| Install | What you get |
| --- | --- |
| **This repository's marketplace** (recommended) | Skills, MCP tools and the inline board |
| **[Codex plugin directory](https://chatgpt.com/plugins/plugins_6a61139e52e88191907919d50300a246)** | Skills only: OpenAI takes plugins with a local MCP server only from approved partners. Add the MCP server below to get the tools too |
| **MCP server only** | The MCP tools and the inline board, without the skills |

### Plugin from this repository

Add this repository as a plugin marketplace, then install the plugin:

```bash
codex plugin marketplace add smekai/taskplanner
codex plugin add taskplanner@refined-taskplanner
```

Start a new Codex task afterwards. Open **Plugins → TaskPlanner** to check that the skills and MCP tools are enabled. Node.js must be installed, because the MCP server runs locally.

Details: [`views/codex/README.md`](../views/codex/README.md).

### MCP server, for the directory plugin or no plugin

The plugin from this repository already carries the server, so skip this if you have it. If both are set up, Codex uses the one from its config, and the tools don't appear twice.

**For all your projects**, in one command:

```bash
codex mcp add taskplanner -- npx -y @smekai/taskplanner
```

**For one project, shared with your team:** in VS Code or Cursor run **TaskPlanner: Setup → Write .codex/config.toml**, or add this to `.codex/config.toml` in the project yourself:

```toml
[mcp_servers.taskplanner]
command = "npx"
args = ["-y", "@smekai/taskplanner"]
```

Codex reads a project's `.codex/config.toml` only when you have marked the project as trusted. Both ways need Node.js, and the first start downloads the package from npm. Start a new Codex task afterwards. Codex starts the server in the folder of the task, so it finds that project's board.

## VS Code

Install **TaskPlanner** from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=refined.taskplanner), open a folder, and click the TaskPlanner icon in the activity bar. The welcome view offers **Initialize Project**; then run **Initialize AI Instructions** so your agents get the workflow.

Views, the setup menu and settings: [`views/vscode/README.md`](../views/vscode/README.md).

## Any MCP host

The MCP server ships on npm. Add it to your host's MCP config, with the absolute path of the project that holds `.tasks/`:

```json
{
  "mcpServers": {
    "taskplanner": {
      "command": "npx",
      "args": ["-y", "@smekai/taskplanner"],
      "env": {
        "TASKPLANNER_WORKSPACE_ROOT": "/absolute/path/to/project"
      }
    }
  }
}
```

Without it, some hosts start the server in another folder: it runs but finds no tasks.

The same package is a library for code that reads or edits the board directly. See [`mcp/README.md`](../mcp/README.md).

## First steps

1. Ask your agent to **set up TaskPlanner**, or run **TaskPlanner: Initialize Project** in VS Code or Cursor. This creates `.tasks/` and the agent instruction files.
2. Add tasks: ask the agent (*"create a P1 task for the login bug"*), use the board's **New task**, or edit `.tasks/BACKLOG.md` by hand.
3. Ask the agent to **work on the next task**, or press **Start with Claude** on a card.

## Task format and agent workflow

Tasks are stored in `.tasks/` as plain markdown:

```
.tasks/
├── config.json
├── BACKLOG.md
├── NEXT.md
├── IN_PROGRESS.md
├── DONE.md
├── REJECTED.md
├── RECURRING.md
├── .gitignore        # keeps local/ out of git; commit it
└── local/RUNS.md     # run history of recurring tasks, only on this machine
```

Each task is a `##` heading section:

```markdown
## TASK-001: Set up OAuth2 authentication
**Priority:** P0 | **Tags:** auth, backend | **Assignee:** Alice
**Updated:** 2026-03-19 14:30

Implement OAuth2 flow with Google and GitHub providers.
Add token refresh logic and session management.

---

## TASK-002: Add rate limiting to API endpoints
**Priority:** P1 | **Tags:** api, security | **Assignee:** Bob
**Updated:** 2026-03-18 09:15

Apply rate limiting middleware to all public endpoints.
Use sliding window algorithm, 100 req/min per API key.

---
```

### Priorities

| Level | Meaning | Color |
|-------|---------|-------|
| P0 | Blocker | Purple |
| P1 | Critical | Red |
| P2 | High | Orange |
| P3 | Medium | Blue |
| P4 | Low | Grey |

### Assignee & Updated

Each task can have an optional **Assignee** (who owns the task) and an **Updated** timestamp (auto-set when tasks are created, moved, or edited). Both fields are searchable in the filtered task list.

### Agent workflow

Setup writes the workflow into **`AGENTS.md`** (Codex and compatible agents), **`CLAUDE.md`** (Claude Code) and **`.cursorrules`** (Cursor). It teaches agents to:

1. Pick the highest-priority task from `.tasks/NEXT.md` or `BACKLOG.md`
2. Move it to `.tasks/IN_PROGRESS.md`
3. Write a `### Plan` subsection under the task (if AI Planning is enabled)
4. Implement the task
5. Move it to `.tasks/DONE.md`

With a plugin installed, agents do each step through the TaskPlanner MCP tools instead of editing the files.

### Several agents on one board

Several agents and editors can work on one board at the same time. The MCP server, the VS Code and Cursor extension and the Claude pane share a short lock (`.tasks/.write-lock`): each change reads the files again under the lock and writes only if nobody edited them in between. So two agents that create, move or update different tasks, or different fields of one task, keep both changes. If another process holds the board for too long, or `config.json` can't be read, the change fails with a message and nothing is written.

What the lock does not do:

- **It does not merge text.** If two agents replace the same field, such as the description or the plan, the last one wins. Give each task to one agent, or read the task again right before replacing a long field.
- **It does not cover edits to the files themselves**: by hand, or by an agent that has the skills but not the MCP tools. TaskPlanner notices such an edit and doesn't write over it, but the edit can write over a change TaskPlanner has just made. Save and reload the file before you edit it, or use the tools.
- **Recording a run doesn't need it.** `taskplanner_record_run` only adds a line to `.tasks/local/RUNS.md`, so it works while another process holds the board and also when `config.json` can't be read. The exception is the first run on a board from 3.1, which moves the old history out of the tasks and takes the lock for that.

### Recurring tasks

Work that never finishes, such as a daily check, lives in the **Recurring** state (`RECURRING.md`). A recurring task has a cron schedule:

```markdown
## TASK-004: Update dependencies
**Priority:** P2 | **Tags:** maintenance
**Repeats:** 0 7 * * 1

---
```

Its runs are kept apart, in `.tasks/local/RUNS.md`, one line per run:

```markdown
# Runs

- TASK-004 — 2026-11-16 07:05 — nothing to update
- TASK-004 — 2026-11-23 07:12 — 3 packages updated, tests green
```

- **The schedule is in UTC.** `0 7 * * 1` is Mondays at 07:00 UTC, whatever your time zone. Five-field cron and shortcuts such as `@daily` work.
- **Due** means the schedule has fired since the last run. A task with a `**Waiting until:**` date in the future is not due yet. The board views mark due tasks, and `taskplanner_list` with `due: true` lists them.
- **TaskPlanner doesn't run the schedule itself.** A scheduler you already have (a Claude scheduled task, cron, CI) starts the agent. The agent does the work and calls `taskplanner_record_run` with a one-line result, which adds a line to the run history. The file keeps every run; the board views and `taskplanner_get` show the last 50 of each task.
- **The run history stays out of git.** TaskPlanner adds `local/` to `.tasks/.gitignore` when it sets up a board and when it records a run, so commit that file once and a run never shows up as a change. If git sees the history anyway, because it already tracks the file or another rule includes it again, `taskplanner_record_run` says how to fix that.
- **The history belongs to one working copy.** A fresh clone or another git worktree starts without it, so recurring tasks show as due there until their first run.
- **Boards from 3.1** kept `**Last run:**` and `### Runs` in the task itself. They still work. The first run recorded after the update moves those lines for the whole board into the history and is the only run that changes a tracked file. Update TaskPlanner in every tool you use on the board: an older version doesn't see the new history.
- Recurring tasks never move to In Progress or Done and need no plan. Create one with `taskplanner_create` and a `repeats` schedule; it goes to Recurring on its own.
- Existing boards gain the Recurring state once, the first time TaskPlanner 3.1 opens them. If you remove it from `config.json`, it stays removed.

### AI Planning

When enabled (default), agents must write a plan before coding. The plan lives inside the task:

```markdown
## TASK-003: Migrate database to PostgreSQL
**Priority:** P1 | **Tags:** database, migration | **Assignee:** Claude
**Updated:** 2026-03-19 10:00

Replace SQLite with PostgreSQL for production readiness.

### Plan

- Add pg driver and connection pool configuration
- Create migration scripts for all existing tables
- Update repository layer to use parameterized queries
- Add integration tests against test database

---
```

When a task is moved to Done, the `### Plan` section is kept as a condensed summary of what was implemented — preserving implementation history for future reference.

Toggle via the Setup menu or set `aiPlanRequired` in `.tasks/config.json`.

### Auto-init

When `autoInitAiFiles` is enabled (default), AI instruction files are automatically created or updated during project initialization — so agents get the workflow from the first commit.

### Version-aware updates and attribution

TaskPlanner records the last synchronized product version in `.tasks/config.json` as `taskplannerVersion`. On activation, a newer installed version refreshes only TaskPlanner marker blocks in `AGENTS.md`, `CLAUDE.md`, and `.cursorrules`, applies safe config defaults, and retries later if any write fails. An older installed version never downgrades project files.

Initialization also adds a small managed TaskPlanner attribution block to an existing root `README.md` by default. The attribution is voluntary, removable, and is not an MIT license requirement. Disable future insertion with **Setup → README Attribution** or set `readmeAttribution` to `false`; disabling it does not delete an existing block.

### Configuration

Custom states, priorities (P0–P4), tags, ID prefix and sort order live in `.tasks/config.json`; see [CONTRIBUTING.md](../CONTRIBUTING.md) for the full reference. Renamed states work in every view, with two known limits: the Claude band uses only **In Progress**, **Next** and **Backlog**, and the MCP board's *Show more* loads completed tasks only for **Done** and **Rejected**.
