---
name: update-taskplanner
description: Synchronize an existing TaskPlanner board with the version bundled in these skills. Use for update, migrate, refresh, or sync requests and for the TaskPlanner version preflight; update only safe config defaults and version metadata in .tasks without changing tasks or user choices.
---

# Update a TaskPlanner Board

<!-- TASKPLANNER:VERSION:3.1.19 -->

## Compare versions

1. Read `.tasks/config.json`. The numeric `version` is only the task-file schema; never use it as the product version.
2. Compare `boardSkillsVersion` with the version in this skill's `TASKPLANNER:VERSION` marker, ignoring any SemVer build metadata after `+`.
3. A missing or malformed stored value: synchronize once. Bundled version newer: synchronize. Equal: no synchronization unless the user explicitly asked for a refresh. Bundled version older than `boardSkillsVersion` or `taskplannerVersion`: warn and do not downgrade.

The bundled version is authoritative. Do not look for newer versions elsewhere.

## Synchronize

1. Add missing safe TaskPlanner config defaults while preserving task states, IDs, priorities, tags, insertion and sort choices, and unknown user fields. Do not change schema `version` except for a defined schema migration. Make sure `.tasks/.gitignore` has the line `local/`, adding only that line: `.tasks/local/` holds the run history of recurring tasks, which stays out of git.
2. Never rewrite task sections, state files, or any file outside `.tasks/`.
3. Only after all writes succeed, set `boardSkillsVersion` to the marker version and save the config. On failure, leave the previous value so a later run retries.
4. Never write `taskplannerVersion`. It records the full TaskPlanner setup, which also refreshes files outside `.tasks/`; leaving it alone lets that setup still run where it is used.

When TaskPlanner tools are in the session and can access the active repository, use them for task operations. The synchronization itself uses direct file operations on `.tasks/config.json`.
