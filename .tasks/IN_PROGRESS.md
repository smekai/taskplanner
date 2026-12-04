# In Progress

## TASK-098: Claude: ship TaskPlanner versions to Claude users (plugin directory and updates)
**Priority:** P1 | **Tags:** setup, ci
**Updated:** 2026-12-04 20:42

Getting a new version to Claude users doesn't work yet. Two problems seen while releasing 3.1.0 (2026-12-04):

**1. Anthropic's plugin directory refuses the plugin.** The portal's blocking findings (Verified-only: local MCP servers, mods, and `.js`/`.html`) mean an unverified org cannot ship the full plugin. **Approach:** ship a skills-only package from `views/claude/plugin` for the directory, and keep the full plugin (pane, band, MCP server) in `views/claude/full` for the repository marketplace. Restoring the full plugin into the directory after Verified is **TASK-100**.

**2. Installed copies don't update.** Documented in TASK-098 work already on `main`: auto-update is off for repository marketplaces; local clones need `git pull` then reload.

Done when Claude users can get the current version in a documented way, and the directory submission either passes or is replaced by a package that can.

### Plan

- **Directory package (skills only):** strip `views/claude/plugin` to what an unverified org can ship — `plugin.json` without `mcpServers`, icon, `skills/`, short README. No hooks, dist, or ui.
- **Full plugin beside it:** move the current plugin (mod, MCP server, board HTML, disclosures README) to `views/claude/full`; point `.claude-plugin/marketplace.json` at it so repository installs keep the pane.
- **Build and versions:** esbuild writes into `full`; copy `plugin/skills` into `full/skills`; bump and validate both manifests and both skill trees.
- **Checks:** split `validate-claude-plugin.js` — directory package (Markdown/JSON/images only, no mcpServers/hooks/js/html) and full plugin (existing mod/server rules, kit test). Update CI paths.
- **Docs:** pre-review skill, CLAUDE.md, AGENTS.md, CONTRIBUTING.md, docs/INSTALL.md (directory = skills; marketplace = full), CHANGELOG.
- **Follow-up task:** create a Backlog task to restore the full plugin into the directory once the org is Verified; TASK-098 closes on the skills-only package.
- **Risks:** marketplace `source` path changes again (document pull/reload); directory may still flag skill text after re-validate; dual install duplicates skills.

---
