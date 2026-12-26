# TaskPlanner — Claude Code plugin

Markdown-based task management for AI agents. This plugin gives Claude Code the ability to read, create, move, plan, and implement tasks stored in `.tasks/` files, and draws a live board pane in the Claude Code terminal and the Claude Desktop Code tab.

The same TaskPlanner ships as separate plugins for Cursor (`views/cursor/`) and Codex (`views/codex/`), and as a VS Code extension.

## What's included

| Component | Description |
|-----------|-------------|
| **MCP Server** | 8 tools: board overview, list, get, create, move, update, record-run (recurring tasks), board-visual (inline UI) |
| **Skills** | TaskPlanner, initialize, update, list, next-task, continue-task, and board workflows |
| **Claude Code board pane** | `/taskplanner:board` (or `/taskboard`) opens a live board beside the transcript in the Claude Code terminal and the Claude Desktop Code tab; a band above the prompt shows the task in progress, or the next one to pick |

## Usage

Once installed, the agent can:

- **Initialize or update a project** — ask to set up TaskPlanner or invoke the initialize/update skills; MCP tools are preferred when available and direct `.tasks` file operations provide the public skills-only fallback
- **Use MCP tools directly** — e.g. "create a P1 task for fixing the login bug"
- **Run recurring work** — tasks in the Recurring state carry a cron schedule (UTC); ask "what recurring work is due?" (`taskplanner_list` with `due: true`), and after a run the agent records the result with `taskplanner_record_run`. TaskPlanner never starts a run itself: a scheduler does, such as a Claude scheduled task, cron or CI. In the board pane a due task is marked on its card and in the tab count, and its **Start** button asks Claude to run it and record the result
- **Show the board** — `/taskplanner:board` (or `/taskboard`) opens the board pane
- **Show the visual board** — ask "open the visual task board" (or invoke `taskplanner_board_visual`) to render an inline interactive kanban where the host supports [MCP Apps](https://modelcontextprotocol.io/extensions/apps)

## Requirements

- A workspace with a `.tasks/` directory (the pane's **Set up TaskPlanner** button, or ask Claude to initialize TaskPlanner)
- Node.js (the MCP server runs as a Node process)
- Built plugin artifacts (`dist/mcp-server.js` and `ui/board/index.html`) present in the plugin package

All TaskPlanner tools accept `workspace_root`. Agent workflows pass the absolute active repository path explicitly because Codex starts bundled MCP servers from the installed plugin cache, not from the repository.

## Installation

Install this full plugin from this repository's marketplace (`.claude-plugin/marketplace.json`). Anthropic's plugin directory lists only the skills-only package, without the board pane, the band and the MCP server. In a Claude Code terminal session:

```
/plugin marketplace add smekai/taskplanner
/plugin install taskplanner@refined-taskplanner
```

From a shell: `claude plugin install taskplanner --marketplace smekai/taskplanner`. In the Claude Desktop app, click **+** next to the prompt box, then **Plugins**, **Add marketplace** with `smekai/taskplanner`, then **Add plugin**. A plugin installed at user scope also loads in the Desktop Code tab's local sessions.

### Getting updates

Claude Code turns auto-update off for marketplaces added this way, so an install stays on the version it got until you update it. Turn auto-update on once: run `/plugin`, open the **Marketplaces** tab, select `refined-taskplanner` and turn auto-update on. Claude Code then refreshes it during a session; run `/reload-plugins` when it reports an update, or start a new session. To update by hand from a shell:

```
claude plugin marketplace update refined-taskplanner
claude plugin update taskplanner@refined-taskplanner
```

If you added the marketplace from a local clone of the repository (`/plugin marketplace add /path/to/taskplanner`), Claude Code runs the plugin in place from that clone, and the commands above don't move it forward. Update the clone instead, then run `/reload-plugins` or start a new session:

```
git -C /path/to/taskplanner pull
```

The repository marketplace reads `views/claude/full`. The clone's marketplace file points there, so pulling is enough: `claude plugin list` shows the folder it reads under `readFromFolder`. A session already running when you pull keeps the old folder until you reload. Anthropic's plugin directory lists a skills-only package from `views/claude/plugin`; install one or the other, not both.

Cursor also loads plugins installed in Claude Code, so an outdated Claude install gives Cursor an outdated TaskPlanner server too.

### Using the board

Then, in a project with `.tasks/`, run `/taskplanner:board` (or the shorter `/taskboard`):

- The pane lists tasks per state (digits switch tabs, `r` refreshes). Open states are sorted by priority, while Done and Rejected keep file order, newest first. A long list shows 50 tasks and a **Show all** button. Pressing a task opens its description and plan. From there you can:
  - **Move to another state**: the row of state buttons (digits) changes the task's status, for example Backlog → Next.
  - **Start with Claude** (`s`): sends "Work on TASK-… (title) following the TaskPlanner workflow." as your next prompt, or "Continue …" for a task already in progress.
  - **Edit with Claude** (`e`): puts "Update TASK-…: " in the prompt box for you to finish. Editing title, description, plan, tags or priority goes through Claude.
- **New task** (`n`) opens a short form: title, priority and state. Enter or **Create** creates it, and the server assigns the ID. The new task then opens, ready for **Edit with Claude** to add a description.
- In the Desktop Code tab the list is richer: a titled header with counts per state, tasks as cards with a coloured priority, and a primary **Start with Claude** button. With Claude Code 2.1.299 or later it also uses the Desktop type scale. The terminal keeps a compact list.
- The pane follows the board while it is open. It rereads `.tasks/` after TaskPlanner tools or file edits there, and checks the files every 5 seconds for changes made elsewhere.
- A band above the prompt names the task **In Progress**; its **Board** button opens the pane. With nothing in progress it shows the highest-priority **Next** task, or **Backlog** task when Next is empty, skipping tasks that are still waiting, and adds a **Start** button that asks Claude to work on it.
- In a folder without `.tasks/`, the band reads *TaskPlanner · no board here* with a **Set up** button, and the pane offers **Set up TaskPlanner**. Both ask Claude to initialize the board. The band's close button asks once more, then hides the band in that folder for good; the pane keeps its setup button. You can also ask Claude to hide the band or bring it back: the plugin gives Claude a `setup_band` tool that does exactly that for the current folder.
- Like the MCP server, the pane finds `.tasks/` in the session folder or in any folder above it, so it also works from a package subfolder.

Requirements and limits:

- Claude Code 2.1.287 or later in the terminal (`claude update`), or 2.1.286 or later in the Desktop Code tab (`/status` shows it). The pane is a Claude Code *mod*, an API Anthropic marks as early access, and it may change between releases.
- The pane is not drawn in Desktop WSL sessions, in the VS Code extension's chat panel, or under `claude -p`. There, the commands reply with a text digest of the board.
- Plugins cannot choose where a pane sits, and the mods API has no way to add a launcher icon to the Desktop top bar. A wide fullscreen terminal docks the pane beside the transcript, and a narrower one opens it above the prompt. The Desktop app places it itself.
- The band looks for the states named **In Progress**, **Next** and **Backlog**. On a board whose `config.json` renames them, the pane works but the band stays empty.
- `/taskplanner:board` is this plugin's `board` skill, which the mod answers by opening the pane. In Cursor and Codex the same skill shows the board through the MCP tools. `/taskboard` is the short name; `/tasks` is built into Claude Code and `/taskplanner` belongs to the plugin's main skill.
- The mod runs unsandboxed with your permissions, like any Claude Code mod. [What the board pane does](#what-the-board-pane-does) lists everything it reads, calls and sends.
- If your project's `.mcp.json` also starts the `@smekai/taskplanner` npm package as a server, Claude sees the TaskPlanner tools twice. That happens because Claude Code merges servers only when their commands match. Remove the project entry once the plugin is installed.

## What the board pane does

The pane and the band are a Claude Code mod: `hooks/register.js`, built unminified from `views/claude/mod/src/` in this repository. This is everything it reads, runs, calls and sends.

### What the mod fetches and what it runs

It fetches nothing from the network, and it runs no command, shell, agent or model: it makes no `$.http.fetch`, `$.process.run`, `$.model.complete` or `$.session.send` call. The only things it runs are the two MCP tools below, on this plugin's own server, which runs locally and makes no network requests either.

### Tools the mod calls itself, without the model asking

The mod calls two tools with `$.mcp.call`, on this plugin's own server (`taskplanner`), with each tool name written as a fixed string. It calls them only when you press a button in the pane, never on a timer or at session start:

- `taskplanner_move`, with `workspace_root`, `task_id` and `target_state`, when you press a state button on an open task.
- `taskplanner_create`, with `workspace_root`, `title`, `priority` and `state`, when you press **Create** or submit the new-task form.

`workspace_root` is the folder that holds `.tasks/`. The mod never calls another server's tools.

### Local data the mod reads, and where it goes

- The board files in `.tasks/` (the state files, `config.json` and the run history of recurring tasks, `local/RUNS.md`), through Claude Code's file API, in the session folder and the folders above it.
- The session's folder and root, the surfaces attached to it, and the Claude Code version.
- This plugin's own store (`$.store`), for the folders where you hid the setup band.

It goes to two places, and only when you press a button:

- **This plugin's own MCP server, on your machine.** The two tool calls above send the board folder, a task's ID and the state you picked, or the title, priority and state you typed for a new task. Nothing else from `.tasks/` is sent, and the server writes only `.tasks/`.
- **Claude, in a prompt you see.** **Start with Claude** and the band's **Start** submit a prompt that holds the task's ID and title; **Edit with Claude** puts them in the prompt box. The exact texts are under "What the mod puts in the prompts it submits". No other field of a task (description, tags, priority, plan) and no other file is put in a prompt.

The session details and the store stay inside the mod: they only decide what the pane shows.

### What the mod reads from the conversation, and where it goes

Through the `tool.call` hook it sees each tool Claude runs. It reads only the tool's name and, for `Edit`, `Write`, `MultiEdit` and `NotebookEdit`, the `file_path`. It uses them only to notice that a TaskPlanner tool ran or a file under `.tasks/` changed, and then rereads the board. It sends none of it anywhere and doesn't keep it. It doesn't read your prompts, Claude's replies, or any other tool input.

### Permissions

The mod does not answer permission checks: your rules decide each move and create.

Without a rule, Claude Code currently asks **Yes / No on every** move or create the pane makes. It offers no "always allow" choice for a plugin's own calls. In auto mode it can refuse them outright with *Classifier unavailable*. See [anthropics/claude-code#105938](https://github.com/anthropics/claude-code/issues/105938).

To let the pane write without a prompt, allow its two tools in `~/.claude/settings.json`, or in a project's `.claude/settings.json` or `.claude/settings.local.json`:

```json
{
  "permissions": {
    "allow": [
      "mcp__plugin_taskplanner_taskplanner__taskplanner_move",
      "mcp__plugin_taskplanner_taskplanner__taskplanner_create"
    ]
  }
}
```

Start a new session after editing the file. The rule also lets Claude itself move and create tasks without asking. A `deny` rule for the same names stops both. The Desktop Code tab reads the same settings files for local sessions. The mobile surface stays read-only.

### What the mod puts in the prompts it submits

The mod submits a prompt (`$.prompt.submit`) only when you press one of these buttons. The prompt is this fixed text plus the task's ID and title from `.tasks/`, and nothing else from the conversation or your files:

- **Start with Claude** and the band's **Start**: `Work on TASK-… (title) following the TaskPlanner workflow.`; `Continue TASK-… (title) following the TaskPlanner workflow.` for a task in progress; `Run recurring task TASK-… (title) now, then record the result with taskplanner_record_run. Do not move it to Done.` for a recurring task.
- **Set up**: `Set up TaskPlanner in this repository with the initialize-taskplanner skill.`
- **Edit with Claude** only puts `Update TASK-… (title): ` in the prompt box. You finish it and send it yourself.

### What the plugin sends, and where

Nothing leaves your machine, apart from the prompts above, which go to Claude like any prompt you type and which you see in the transcript. The mod makes no network requests; its tool calls go to this plugin's own MCP server on your machine. The MCP server (`dist/mcp-server.js`, bundled from `mcp/src/server.ts` in this repository) runs locally over stdio, reads and writes only `.tasks/`, and sends nothing anywhere. It starts one other program: after `taskplanner_record_run` it asks your local `git` (`git check-ignore`) whether it ignores the run history, to warn you if it doesn't.

### Credentials

Neither the mod nor the MCP server reads a credential, token or key, and neither asks for one. To find the board folder, the server reads only these environment variables, which hold folder paths: `TASKPLANNER_WORKSPACE_ROOT`, `CLAUDE_PROJECT_DIR`, `CURSOR_WORKSPACE_ROOT`, `VSCODE_WORKSPACE_ROOT`, `PWD` and `INIT_CWD`. It uses them only to locate `.tasks/` and sends them nowhere.

### Hooks, and what each does with what it sees

| Hook | What it receives | What it does |
| --- | --- | --- |
| `session.start` | the start of a session | Registers `/taskboard` and the `setup_band` tool, reads the Claude Code version, and reads the board |
| `command.run` (`/taskboard`, `/taskplanner:board`) | your command | Opens the pane, or replies with a text digest of the board where no pane can be drawn |
| `ui.render` (Pane, AbovePrompt) | the pane's or the band's turn to draw | Draws the board and the band from the `.tasks/` files it read. Where there is no board, it checks this plugin's own store (`~/.claude/plugins/store/`) for a mark that you hid the setup band in that folder; one key per folder path, kept on your machine |
| `ui.press`, `ui.input`, `ui.select` | a press, typing or a pick in one of this plugin's own controls | Runs that control's action: switches tabs, opens a task, fills the new-task form, or calls `taskplanner_move` or `taskplanner_create` for that one action. Controls of other plugins pass through |
| `tool.call` | each tool Claude runs | Answers its own `setup_band` tool by saving or clearing this folder's mark in the plugin store. For other tools it reads the tool name, and `file_path` for file edits. After a TaskPlanner write or an edit under `.tasks/`, it rereads the board. It passes the call through unchanged |
| `turn.complete` | the end of each turn | Reads nothing from the turn; it checks whether the `.tasks/` files changed and rereads them if so |
| `ui.close` | the pane closing | Stops checking the files every 5 seconds |

### Third-party code in the bundles

Two files are minified bundles built by `esbuild.js` in this repository, each under 256 KiB; CI checks that the committed files match their sources:

- `dist/mcp-server.js` is `mcp/src/server.ts` with the TaskPlanner core, the MCP SDK and zod. The SDK's ajv-based validator is replaced with a stub, because it serves only elicitation, which this server never requests. zod keeps only its English messages, and the SDK's support for zod 3 schemas is left out, because this server's schemas are zod 4.
- `ui/board/index.html` is the MCP Apps board (`views/mcp-app/board/`) with the MCP Apps SDK and zod, trimmed the same way.

URL patterns and URL-checking code inside these files belong to those libraries. Neither file fetches anything at run time.

## Task format

Tasks live in `.tasks/*.md` as `## TASK-###: Title` sections separated by `---`:

```markdown
## TASK-001: Example task
**Priority:** P1
**Tags:** feature, core

Description in markdown.

---
```

## License

MIT. The optional README attribution added during initialization is voluntary and removable; it is not a license condition.
