# TaskPlanner — Claude Code plugin (directory)

Markdown-based task management for AI agents. This package gives Claude Code skills that read, create, move, plan, and implement tasks stored in `.tasks/` files in your repository.

It is skills only: no server, hooks or scripts. The skills work on the `.tasks/` files with Claude's own file tools and write nothing outside `.tasks/`.

## What's included

| Component | Description |
|-----------|-------------|
| **Skills** | TaskPlanner, initialize, update, list, next-task, continue-task, and board workflows |

When TaskPlanner's tools are already in the session, the skills use them; otherwise they read and write the `.tasks/` files directly.

## Usage

Ask Claude to:

- **Set up or update a board** — create `.tasks/` or bring its config up to date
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

MIT.
