# Done

## TASK-102: Claude directory manifest holds no link or path
**Priority:** P1 | **Tags:** setup, ci
**Updated:** 2026-12-11 18:22

The portal's text check still refuses the skills-only package, naming only `.claude-plugin/plugin.json` (download, web address, or link). The manifest's only link is `homepage`, and `description` names `.tasks/`. Remove both from the directory manifest and make the static check scan the whole manifest. Part of TASK-098.

### Plan

- Directory `plugin.json`: `homepage`, `commands` and the `.tasks/` path in `description` removed.
- `scripts/validate-claude-plugin.js` scans the whole manifest and refuses dot-folder paths in it; pre-review and `views/claude/CLAUDE.md` say so.
- `npm run release:check` passes; a manifest with a link makes the static check fail.
- Next: Check for new commits in the portal; appeal if `plugin.json` is refused again.

---
## TASK-101: Claude directory package passes the portal's text check
**Priority:** P1 | **Tags:** docs, setup
**Updated:** 2026-12-10 21:01

The portal flags the skills-only package in `views/claude/plugin`: names of agent and settings files (CLAUDE.md, AGENTS.md, .cursorrules, .mcp.json), install/upgrade wording, and web addresses in skills, README and `plugin.json`. The UI band and pane stay in the full plugin (`views/claude/full`, GitHub marketplace): a mod is `.js`, which the directory takes only from a Verified organization.

### Plan

Done. The skills no longer get copied between the two Claude folders. `views/claude/full/skills` keeps the full text; `views/claude/plugin/skills` is trimmed:
- initialize and update work only inside `.tasks/`: no agent-file blocks, no README attribution, no upgrade checks;
- they record their own `boardSkillsVersion` and never write the shared `taskplannerVersion`, so the full plugin, Codex and Cursor still sync their managed files;
- no install, marketplace, GitHub or full-plugin wording.

The README limits the "only `.tasks/`" promise to board setup and update. The directory `plugin.json` keeps only `homepage` as a link. `validate:claude-plugin:static` scans the directory package for the portal's flagged words, and the `pre-review` skill has a row for that. PR #60 is closed: the split stays.

---
## TASK-088: TaskPlanner 3.1 release: recurring tasks
**Priority:** P0 | **Tags:** feature, core, ui, docs | **Epic:** 3.1
**Updated:** 2026-12-04 10:03

Scope for 3.1. Some work never reaches Done. The daily store-status watch (Claude directory, Cursor Marketplace, Codex directory, VS Code Marketplace, Open VSX, npm) runs every day as the `taskplanner-release-watch` scheduled task, and the board doesn't know about it. 3.1 puts that kind of work on the board.

### Decisions
- **Model:** a new built-in **Recurring** state (`RECURRING.md`). Tasks in it never leave it. A config migration adds the state to existing boards, the same way Rejected was added.
- **Schedule:** a cron expression in `**Repeats:**`, evaluated in UTC like every other date on the board. The board shows a task as due when the cron has fired since `**Last run:**`.
- **Run result:** `**Last run:**` plus a `### Runs` section with the last 7 one-line results. Older lines are trimmed automatically.
- TaskPlanner doesn't run anything itself. A scheduler (a Claude scheduled task, cron, CI) does the work and records the run through MCP.
- **Quality gate:** before the release, a code quality pass with the project skill `/code-quality`.

### Phases
- A. TASK-087: core. The state, the fields, `isDue` and `recordRun`. Done (PR #40).
- B. TASK-089: MCP tools, including `taskplanner_record_run`. Done (PR #42).
- C. TASK-090: views (Claude pane and band, MCP-app board, VS Code) and agent instructions. Done (PR #43).
- D. TASK-091: the daily release watch records its runs on the board as TASK-095. Done (PR #45, first run 2026-11-26).
- E. TASK-092: skip the write when nothing changed. Already delivered in 3.0 by TASK-077; closed without code.
- F. TASK-094: code quality pass with `/code-quality`. Done (PRs #48–#51).
- G. TASK-093: docs and release on every store. Done (PR #52; 3.1.0 on VS Code Marketplace, Open VSX and npm on 2026-12-04).

The LinkedIn announcement (TASK-085) follows the release.

---
## TASK-093: 3.1 phase G: docs and release 3.1 on every store
**Priority:** P1 | **Tags:** docs, ci | **Epic:** 3.1
**Updated:** 2026-12-04 10:19

Phase G of TASK-088. Last in the epic, after phases A–F, including the code quality pass (TASK-094).

- **Docs:**
  - Root README "How it works" with a recurring task example.
  - `docs/INSTALL.md` task format and agent workflow.
  - Per-host READMEs and the VS Code Marketplace README.
  - Say plainly that cron runs in UTC and that TaskPlanner doesn't run the schedule itself.
- **Changelog:** a `[3.1.0]` section with the date. Release notes written for users.
- **Gate:** `npm run release:check` green.
- **Publish:** VS Code Marketplace, Open VSX, npm `@smekai/taskplanner`, the Claude plugin (repository marketplace; the directory listing is still under review), Cursor and Codex. Tag `v3.1.x`.
- **Check:** the daily release watch confirms 3.1 is live everywhere.

**Scope narrowed at close (2026-12-04):** this task closes with 3.1.0 live on the VS Code Marketplace, Open VSX and npm, the three repository marketplaces on `main`, and the `v3.1.0` tag. The public directory listings move out: the Codex directory and the Cursor Marketplace to TASK-099, the Claude plugin directory to TASK-098. The all-store check from the release watch is TASK-099's done criterion.

Then TASK-085 (LinkedIn post) can start.

### Plan

- **Docs (PR #52):** root README, `docs/INSTALL.md`, every host README, the VS Code Marketplace page and `mcp/README.md` explain recurring tasks: cron in UTC, a scheduler (not TaskPlanner) starts each run and records it with `taskplanner_record_run`. Codex submission release notes describe 3.1. Review fixes: the `mcp/README.md` task examples had a blank line after the heading, which drops every metadata field; the Codex downgrade case now uses 9.0.0 vs the installed version.
- **Release 3.1.0** from `bed3a16`: `[3.1.0] - 2026-11-27` in CHANGELOG, `release:check` green. Tag `v3.1.0` at `bed3a16` and GitHub Release "TaskPlanner 3.1.0" with the VSIX attached (2026-12-04).
- **Checked by hand before publishing:** Claude (pane, band), VS Code (list, task view with last run and history, kanban), Cursor (editor views; Agents Window after a Cursor update fixed plugin loading), Codex (`codex exec` end to end on a temp board, and plain-language board questions).
- **Published and confirmed:** VS Code Marketplace, Open VSX and npm on 3.1.0; the Claude, Cursor and Codex repository marketplaces read `main`.
- **Moved out, not done here:** Codex directory (3.1.0 submitted, under review) and Cursor Marketplace (never listed) → TASK-099; Claude plugin directory (refused: mods, local MCP and `.js`/`.ts` need a Verified organization) and stale installed copies → TASK-098.
- **Other follow-ups:** explicit `workspace_root` must not fall back to another board (3.1.1), a trusted publishing release workflow, TASK-097 (Cursor Agents Window board).

---
