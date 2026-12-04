# In Progress

## TASK-098: Claude: ship TaskPlanner versions to Claude users (plugin directory and updates)
**Priority:** P1 | **Tags:** setup, ci
**Updated:** 2026-12-04 13:57

Getting a new version to Claude users doesn't work yet. Two problems seen while releasing 3.1.0 (2026-12-04):

**1. Anthropic's plugin directory refuses the plugin.** Latest check: "Validation failed · Directory policy failed". Findings, all blocking:
- **Verified organization only:** local MCP servers, mods, and files outside the allowed list (`CLAUDE.md`, `AGENTS.md`, `.claude/rules`, `.html`, `.js`, `.ts`) are accepted only from Verified organizations; ours isn't one. The allowed types are Markdown, text, JSON, YAML and images; skills go in `skills/`.
- **The mod** (`hooks/register.js`): "This plugin includes a mod — remove the mod"; the directory couldn't read it completely or follow its code (3 findings: write each call as `$.noun.method(...)`, each registration as `on("event", hook)` on its own line, pass `$` only as one whole argument to a function declared at the top of the file).
- **What the mod does, to be said in the plugin README** if it stays: it can fetch from the network and run commands or tools; it calls tools itself without the model asking (line 1720); it reads local data and the conversation and can send data out (line 1720); it submits prompts that can carry text out (line 1830).
- **`dist/mcp-server.js`**: a file the validator couldn't inspect (programs and scripts need a Verified organization; text files over 256 KB are refused).
- **Credential:** `.claude-plugin/plugin.json` — a `key` is read in `mod/test/paneView.spec.ts` and could be sent to a server; ask for it through a `userConfig` option (`sensitive: true`) or use a fake value in tests and docs.

Options to weigh: become a Verified organization; or submit a directory-only package (skills and instructions only, like the Codex directory's skills-only ZIP) from a subfolder, keeping the full plugin (MCP server, pane, band) in the repository marketplace; or both.

**2. Installed copies don't update.** The user's Claude install from the repository marketplace (local directory source) stayed on 3.0.22 from 2026-11-11 while `main` moved to 3.1.0, and Cursor imports that cached Claude plugin, so Cursor ran the 3.0.22 MCP server. Find how Claude Code updates marketplace plugins (auto-update, `claude plugin update`, version bump detection) and say in the install guide how users get a new version.

Done when Claude users can get the current version in a documented way, and the directory submission either passes or is replaced by a package that can.

### Plan

- **Smaller server and board (all hosts):** an esbuild plugin resolves `zod/v4/locales/index.js` to English only and stubs `zod/v3` + `zod-to-json-schema` (SDK compat for zod 3 schemas, unused). Measured: server 502 → ~235 KB, board 399 → ~199 KB; a build check keeps both under 256 KiB.
- **Plugin folder ships only runtime files:** root moves to `views/claude/plugin/` (marketplace source updated); `mod/src`, `mod/test`, `tsconfig.json` and the folder note stay outside. The kit test runs on a temp copy.
- **Mod in the validator's form:** no closures capturing `$`; buttons carry keys and the `ui.press` hook routes them to top-level functions taking `$`; one `on(...)` per line.
- **README:** disclosures under the finding headings (tools called without the model, data read/sent, prompts submitted, hooks).
- **Docs:** how repository-marketplace installs get updates (auto-update off by default), and local-clone installs (pull the clone, reload).
- **Checks:** `validate-claude-plugin.js` enforces file size/count, no `.ts`/`CLAUDE.md` in the plugin folder, one-line registrations; `--static` runs in CI. Added after #55: the name stays `taskplanner`, accepted file types only, no `bin/` or symlinks, command paths use only `${CLAUDE_PLUGIN_ROOT}`, CRLF-safe registration check.
- **Submission:** a submission can't change its folder, so the one on `views/claude` is withdrawn and `views/claude/plugin` submitted anew; `.js`/`.html` and >500 KiB text need Verified, requested in the portal.
- **Gate:** every PR first passes the `pre-review` skill (`.claude/skills/pre-review/SKILL.md`): `release:check` plus the directory rules table.
- **Risks:** stubbing zod v3 compat (covered by the MCP smoke test); key-based press routing must keep every pane and band action (kit test + hand check).

---
