# @smekai/taskplanner

[TaskPlanner](https://github.com/smekai/taskplanner)'s task board as a standalone npm package — as a
library you call, and as an MCP server you spawn.

TaskPlanner stores tasks as markdown in a repository's `.tasks/` directory. This package reads and
writes that board: directly from your code, or over stdio for an MCP client. It is the same server
the VS Code extension and the Cursor/Codex plugin run, built from the same sources. There is one
board parser, not a fork.

```bash
npm install @smekai/taskplanner
```

The published bundle is self-contained (the MCP SDK and Zod are bundled in), so the package has no
runtime dependencies. It is CommonJS and requires Node >= 20.

## Two entry points

Pick by who is calling:

| Entry      | Import                           | Use when                                                                                                   |
| ---------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Library    | `@smekai/taskplanner`            | **Your own code** reads or edits the board. Direct calls, typed, no subprocess.                            |
| MCP server | `@smekai/taskplanner/mcp-server` | **A model** picks the tools. Spawned over stdio; ships tool schemas, descriptions, and safety annotations. |

Both are built from the same `src/core/`, so they cannot disagree about what a board says. Use both
in one host if it suits — the agent gets MCP tools, your own code calls the library.

## Using it as a library

```js
const { parseTasks, TaskStore, FileStore, ConfigManager } = require('@smekai/taskplanner');

// Parse a single state file
const { tasks, warnings } = parseTasks(fs.readFileSync('.tasks/BACKLOG.md', 'utf8'));

// Or drive the whole board
const configManager = new ConfigManager('/path/to/repo/.tasks');
configManager.load();
const store = new TaskStore(configManager, new FileStore('/path/to/repo/.tasks'));
store.reload();
store.moveTask('TASK-001', 'In Progress');
```

TypeScript declarations ship with the package. ESM named imports work too:

```js
import { parseTasks } from '@smekai/taskplanner';
```

Several processes can change one board. Creating, updating, moving, reordering, deleting and archiving tasks
takes `.tasks/.write-lock`, reads the files again and writes only if nobody edited them in between. Such a
call throws, and writes nothing, when another process holds the board too long, when `config.json` cannot be
read, or when the target state does not take the task. `placementRefusal` gives that last reason before you
try.

The lock orders writes; it does not merge them. `updateTask` replaces whole fields, so when two callers
replace the same one, the last wins: read the task again right before you build a new description or plan.

`recordRun` is the exception. It appends one line to `.tasks/local/RUNS.md` without the lock and without
checking `config.json` again, so it can write while other changes are refused. Only when tasks still hold
their history from 3.1 does it take the lock first, to move that history.

Requiring the library does **not** start a server — that lives on its own subpath precisely so this
import stays inert.

## Spawning the server

**Spawn `process.execPath` with a resolved module path. Never spawn a bare bin name.**

```js
const { spawn } = require('node:child_process');

const serverPath = require.resolve('@smekai/taskplanner/mcp-server');

const child = spawn(process.execPath, [serverPath], {
  env: { ...process.env, TASKPLANNER_WORKSPACE_ROOT: '/path/to/the/repo' },
  stdio: ['pipe', 'pipe', 'pipe'],
});
```

From ESM:

```js
import { createRequire } from 'node:module';
const serverPath = createRequire(import.meta.url).resolve('@smekai/taskplanner/mcp-server');
```

Why not the bin name? `taskplanner-mcp` resolves to a `.cmd` shim on Windows, and spawning a `.cmd`
requires `shell: true` under Node >= 20's [command injection
rule](https://nodejs.org/en/blog/vulnerability/april-2024-security-releases-2) — which then
re-introduces quoting problems on paths with spaces. `process.execPath` plus a resolved path has
none of that, and behaves identically on Windows, macOS, and Linux. The `taskplanner-mcp` bin
exists for `npx` and interactive shell use only.

## Telling the server which repository to read

The server needs a workspace root. In order of precedence:

1. The `workspace_root` argument on any tool call — per call, so one client can drive several
   repositories. When it is given, nothing else is tried.
2. The `TASKPLANNER_WORKSPACE_ROOT` environment variable — process-wide, for a host that spawns one
   server per repository.
3. MCP `roots/list`, if the client advertises the `roots` capability.
4. The process working directory.

Both path 1 and path 2 are supported and stay supported; editor clients tend to use the tool input,
and hosts driving several projects from one process tend to use the environment variable.

Whichever root is supplied, the server walks **up** from it looking for a `.tasks/config.json`, so
pointing it at a subdirectory of the repository works.

A `workspace_root` that doesn't exist, or has no board in it or above it, makes the call fail with an
error that names the folder: the server never opens another board instead. Without `workspace_root`,
the server goes through the rest of the list, and if no `.tasks/` is found, tool calls fail with an
error listing every directory that was checked.

## MCP client configuration

For clients that read a JSON config, resolve the path once and write it in:

```json
{
  "mcpServers": {
    "taskplanner": {
      "command": "node",
      "args": ["/absolute/path/to/node_modules/@smekai/taskplanner/dist/mcp-server.js"],
      "env": { "TASKPLANNER_WORKSPACE_ROOT": "/path/to/the/repo" }
    }
  }
}
```

## Tools

| Tool                       | Purpose                                                                         |
| -------------------------- | ------------------------------------------------------------------------------- |
| `taskplanner_board`        | Board overview: task counts per state, optionally every task.                   |
| `taskplanner_list`         | List tasks by state, text (tags too), or `due: true` for recurring work.        |
| `taskplanner_get`          | Read one task by ID, including its `### Plan` and run history.                  |
| `taskplanner_create`       | Create a task in a given state; with `repeats` (cron, UTC) it is recurring.     |
| `taskplanner_update`       | Update title, description, priority, tags, assignee, schedule, or plan.         |
| `taskplanner_move`         | Move a task to another state.                                                   |
| `taskplanner_record_run`   | Record a run of a recurring task: last run time and a one-line result.          |
| `taskplanner_board_visual` | Board as an MCP App UI resource; the board refreshes through it.                |

Every tool accepts the optional `workspace_root` argument described above.

## Task fields

Tasks are plain markdown sections and may be written by tools other than TaskPlanner. All task
metadata round-trips through this server unchanged, including `**Assignee:**`:

```markdown
## TASK-001: Task title
**Priority:** P1
**Tags:** core
**Assignee:** owner

Description.

---
```

Reading that task back reports `assignee: "owner"`, and the value survives `taskplanner_update` and
`taskplanner_move`. (The serializer normalises metadata onto a single `|`-joined line when it
rewrites a section — the field and its value are preserved, the line layout is not.)

A recurring task lives in the Recurring state and adds a schedule:

```markdown
## TASK-002: Check the release on every store
**Priority:** P2
**Repeats:** 0 8 * * *

---
```

`**Repeats:**` is five-field cron or a shortcut such as `@daily`, evaluated in UTC like every
date on the board. The server never runs the schedule: whatever runs the work calls
`taskplanner_record_run`, and `taskplanner_list` with `due: true` returns the tasks whose
schedule has fired since their last run.

Runs are appended to `.tasks/local/RUNS.md`, and the server keeps that folder out
of git with a `local/` line in `.tasks/.gitignore`. A run therefore changes no tracked file, and a
fresh clone or another worktree starts without the history. `taskplanner_get` returns the last 50 runs of a task; lists
show the latest 7. Boards from 3.1 that hold `**Last run:**` and `### Runs` in markdown are read as
before and moved on the first recorded run. For a library consumer, `TaskStore` returns `lastRun` and
`runs` from both places, while `parseTasks` sees only what the markdown holds.

## License

MIT
