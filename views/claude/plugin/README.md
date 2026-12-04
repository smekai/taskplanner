# TaskPlanner — Claude Code plugin (directory)

Markdown-based task management for AI agents. This package gives Claude Code skills that read, create, move, plan, and implement tasks stored in `.tasks/` files in your repository.

It is the skills-only listing for Anthropic's plugin directory. The full plugin — MCP tools, a live board pane (`/taskplanner:board`), and a band above the prompt — installs from this repository's marketplace. See [docs/INSTALL.md](https://github.com/smekai/taskplanner/blob/main/docs/INSTALL.md#claude-code-and-claude-desktop). Install one or the other, not both, so skills are not duplicated.

## Installation

From Anthropic's plugin directory (this package), or from this repository's marketplace for the full plugin:

```
/plugin install taskplanner --marketplace smekai/taskplanner
```

## What's included

| Component | Description |
|-----------|-------------|
| **Skills** | TaskPlanner, initialize, update, list, next-task, continue-task, and board workflows |

The skills prefer MCP tools when a TaskPlanner server is available, and otherwise operate on `.tasks/` files directly.

## Usage

Once installed, ask Claude to:

- **Initialize or update a project** — set up TaskPlanner or sync managed agent instructions
- **List, create, move, or update tasks** — work against the board in `.tasks/`
- **Run recurring work** — find due recurring tasks and record each run
- **Show the board** — summarize counts and the tasks in progress or next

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
