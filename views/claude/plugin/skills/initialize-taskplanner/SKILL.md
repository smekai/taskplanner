---
name: initialize-taskplanner
description: Initialize TaskPlanner in a repository. Use for setup, initialize, create-board, or first-time TaskPlanner requests; create the .tasks board and its version metadata without overwriting existing project content.
---

# Initialize TaskPlanner

<!-- TASKPLANNER:VERSION:3.1.19 -->

1. Locate the active repository root. If `.tasks/config.json` already exists, do not replace the board; follow the sibling `update-taskplanner` skill instead.
2. Create `.tasks/` and `config.json` with schema `version: 4`, `boardSkillsVersion` set to the version in this skill's `TASKPLANNER:VERSION` marker (leave `taskplannerVersion` out: it records the full TaskPlanner setup, which these skills don't do), `idPrefix: "TASK"`, `nextId: 1`, the six default states (Backlog, Next, In Progress, Done, Rejected, Recurring), priorities P0-P4, empty tags, top insertion, required AI plans, and priority sorting.
3. Create missing state files with `# <State>` headings and create `WORK_LOG.md` with a short completion-log heading/template. Never overwrite an existing file. Create `.tasks/.gitignore` with the line `local/`, or add that line to an existing one: `.tasks/local/` holds the run history of recurring tasks, which stays out of git.
4. Verify every required board file exists and the stored `boardSkillsVersion` matches that marker.

This skill writes only inside `.tasks/`. The workflow itself comes from the sibling `taskplanner` skill, so no other project file needs to change.
