# TaskPlanner — Claude Code plugin (directory)

Markdown-based task management for AI agents. This package gives Claude Code skills that read, create, move, plan, and implement tasks stored in `.tasks/` files in your repository.

This is the skills-only package for Anthropic's plugin directory. It declares no MCP server, hooks or scripts: the skills work on the `.tasks/` files with Claude's own file tools, and nothing in it asks you or Claude to add a server.

TaskPlanner also has a separate full plugin, published from the [smekai/taskplanner](https://github.com/smekai/taskplanner) repository, that adds TaskPlanner's own tools and a live board pane. Use one or the other, not both, so the skills don't load twice.

## Installation

Install it from Anthropic's plugin directory.

## What's included

| Component | Description |
|-----------|-------------|
| **Skills** | TaskPlanner, initialize, update, list, next-task, continue-task, and board workflows |

When TaskPlanner's tools are already in the session, from the full plugin, the skills use them; otherwise they read and write the `.tasks/` files directly.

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
