# Recurring

## TASK-095: Daily store-status watch
**Priority:** P2 | **Tags:** ci
**Updated:** 2026-12-25 11:58
**Repeats:** 0 8 * * *

Checks every day which TaskPlanner version is live on each store: npm `@smekai/taskplanner`, the VS Code Marketplace, Open VSX, the Cursor Marketplace, Anthropic's Claude plugin directory and the Codex plugin directory, plus downloads, installs and GitHub numbers with deltas. It reports in Russian and keeps the "README stats" PR up to date.

- **Runs as** the Claude scheduled task `taskplanner-release-watch`, at 10:00 local time (09:00 UTC in winter, 08:00 UTC in summer). Prompt: `~/.claude/scheduled-tasks/taskplanner-release-watch/SKILL.md`; history: `history.jsonl` beside it.
- **Records each run** in the run history of the main checkout, `.tasks/local/RUNS.md`, which git ignores. The "README stats" PR (branch `feature/readme-stats`) carries only the README table. Other clones and worktrees have no history, so this task reads as due there.
- **Set up by** TASK-091.

---
