# views/claude/ — Claude Code plugins

Two ship folders, sources beside them:

- **`plugin/`** — skills-only package for Anthropic's plugin directory: `.claude-plugin/plugin.json` (no `mcpServers`), `skills/`, short `README.md`, listing icon. No hooks, dist or ui. `npm run validate:claude-plugin:static` enforces that.
- **`full/`** — full plugin for the repository marketplace (`.claude-plugin/marketplace.json` `source`): manifest with `mcpServers`, `hooks/`, `dist/mcp-server.js`, `ui/board/index.html`, disclosures README, and its own `skills/` with the full text. Built files land here.

Restoring the full plugin into the directory after Verified is TASK-100. The full list of directory rules is the `pre-review` skill (`.claude/skills/pre-review/SKILL.md`).

- Mod source: `mod/src/` (pane and band), built into `full/hooks/register.js`. `register.ts` is the only file that uses the mods API `$`; the rest is pure. Write `$` the way the directory's validator follows it: each call as `$.noun.method(...)` inside a top-level function that takes `$` whole, every hook's first parameter named `$`, and each `on('event', handler)` registration on one line with a named handler. Presses, typing and picks go through the `ui.press`, `ui.input` and `ui.select` hooks, routed by element key (`pressAction` in `boardModel.ts`); element handlers in `paneView.ts` are a shared no-op, so no closure captures `$` except the two `$.clock.every` callbacks.
- The mod is a neutral ESM bundle with no node `fs`. It reads `.tasks/` through `$.fs` with the core parser, and writes through this plugin's MCP server from button presses and the new-task form. Lint forbids node modules, `core/store`, `configManager` and other harnesses.
- Skills: `full/skills` has the full text; `plugin/skills` is trimmed for the directory's text check (only `.tasks/`, no agent or settings file names, no links or install wording; the directory `plugin.json` has no `homepage` and names no `.tasks/`-style path). Change both when a workflow changes. Cursor and Codex have theirs; keep the version markers via `npm run build` + the pre-commit hook.
- Tests: `mod/test/*.spec.ts` (Vitest); `npm run validate:claude-plugin` runs `claude plugin validate` on both folders and the mod kit test (`mod/test/pane.test.ts`, copied next to a temporary copy of `full/`, Claude Code ≥ 2.1.287). `mod/test/kit.d.ts` types the part of the kit that test uses; extend it when a test needs more.
