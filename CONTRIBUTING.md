# Contributing to TaskPlanner

[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=refined.taskplanner) | [Open VSX](https://open-vsx.org/extension/refined/taskplanner) | [GitHub](https://github.com/smekai/taskplanner)

Thanks for your interest in contributing! This guide covers everything you need to get started.

## Prerequisites

- [Node.js](https://nodejs.org/) (v24+)
- [VS Code](https://code.visualstudio.com/)
- npm (comes with Node.js)

## Getting Started

```bash
git clone https://github.com/smekai/taskplanner.git
cd taskplanner
npm install
```

To run the extension in development mode:

1. Open the project in VS Code
2. Press **F5** to launch the Extension Development Host
3. The extension activates in the new VS Code window

## Tech Stack

- **Language:** TypeScript (strict mode)
- **Bundler:** esbuild
- **Unit tests:** Vitest (`npm test`)
- **Linter:** ESLint (`npm run lint`)
- **Formatter:** Prettier (`npm run format`)

## Key Commands

```bash
npm install          # Install dependencies
npm run build        # Production build (esbuild)
npm run watch        # Dev build with watch mode
npm run validate:cursor-plugin  # Validate Cursor plugin manifest/artifacts
npm run validate:codex-plugin   # Validate Codex plugin manifest/marketplace
npm run validate:claude-plugin  # claude plugin validate + test (Claude Code 2.1.287+)
npm run validate:claude-plugin:static  # Directory rules only, no Claude CLI (runs in CI)
npm run release:check # Build + plugin readiness checks
npm run smoke:mcp-server        # Pack, install, and test the npm package (after a build; runs in CI)
npm test             # Run unit tests (Vitest)
npm run lint         # Run ESLint
npm run format       # Run Prettier
npm run package      # Create .vsix package
```

## Release Channels

TaskPlanner is distributed through three channels:

- **Extension channel**: VS Code Marketplace / Open VSX (`refined.taskplanner`) for editor UI/runtime features.
- **Plugin channel**: one plugin per host, `views/claude/`, `views/cursor/` and `views/codex/`, each with its own manifest and skills. Claude ships two folders: `views/claude/plugin` (skills-only directory package) and `views/claude/full` (repository marketplace with MCP server and board pane). Cursor also gets its rules and commands.
- **npm channel**: [`@smekai/taskplanner`](mcp/README.md) (`mcp/`) — the board as a library and as an MCP server, for any host that is not an editor plugin install.

Every commit must include a patch version bump. The configured pre-commit hook runs `scripts/bump-version.js` and stages all synchronized version-bearing files. If an exact release version was set manually before committing, use `--no-verify` only after `npm run validate:versions` passes to avoid a second bump.

When preparing a plugin publish, run `npm run release:check` before submitting the repository at [cursor.com/marketplace/publish](https://cursor.com/marketplace/publish).

### Cursor Marketplace submit (manual)

1. Confirm [github.com/smekai/taskplanner](https://github.com/smekai/taskplanner) is **public** and `main` includes `views/cursor/` plus `.cursor-plugin/marketplace.json`.
2. Run `npm run release:check`, copy `views/cursor` to `%USERPROFILE%\.cursor\plugins\local\taskplanner`, restart Cursor, and smoke-test the MCP server, skills, and board.
3. Sign into Cursor → open [cursor.com/marketplace/publish](https://cursor.com/marketplace/publish) → submit repository URL `https://github.com/smekai/taskplanner`.
4. Wait for Cursor’s manual review (not self-serve). Re-index after later updates.

### Extension publish (VS Code Marketplace + Open VSX)

Identity stays `refined.taskplanner`. The VSIX holds only what `files` in the root `package.json` lists, so a stray file in the repository can't be published; add a new shipped file there. Package then publish with your publisher PATs:

```bash
npm run package
# VS Code Marketplace (Azure DevOps PAT with Marketplace scope for publisher refined):
npx @vscode/vsce publish --packagePath dist/vscode/taskplanner-<version>.vsix --pat <VSCE_PAT>
# Open VSX (token from https://open-vsx.org/user-settings/tokens for namespace refined):
npx ovsx publish dist/vscode/taskplanner-<version>.vsix -p <OVSX_PAT>
```

### npm publish (`@smekai/taskplanner`)

The MCP server is published from `mcp/`. Each plugin in `views/{claude,cursor,codex}/dist/` ships the
**same bundle bytes** — `esbuild.js` builds once into `mcp/dist/` and copies, and
`npm run validate:versions` fails if any copy diverges. There is one MCP server in this repo, in
four install locations; do not build a second one.

The package has two entry points, both built from `src/core/`:

| Specifier | Output | For |
| --- | --- | --- |
| `@smekai/taskplanner` | `dist/index.js` + `dist/*.d.ts` | The library, from `src/core/index.ts`. Callers using their own code. |
| `@smekai/taskplanner/mcp-server` | `dist/mcp-server.js` | The stdio server, from `mcp/src/server.ts`. Callers exposing tools to a model. |

Types come from `npm run build:types` (`tsconfig.types.json`, declaration-only), which `npm run build`
chains after esbuild. `npm run watch` does **not** rebuild them — run `build:types` if you are
changing the library's public shape. Anything added to `src/core/index.ts` becomes public API.

`mcp/dist/` and `mcp/ui/` are generated and gitignored, so the build
must run before the pack:

```bash
npm run release:check                       # includes the build and the published-artifact smoke test
npm publish ./mcp --access public
```

`@smekai` is the personal scope of the `smekai` npm account, so no organization is involved and
nothing needs creating. `--access public` is required because scoped packages default to private,
which is a paid plan; `publishConfig.access` already sets it, and the flag repeats it explicitly.

Publishing requires 2FA on the account — a passkey or security key, set up at
[npmjs.com/settings/~/profile](https://www.npmjs.com/settings/~/profile). npm stopped accepting new
authenticator-app (TOTP) enrolments in September 2025.

Whoever runs `npm publish` is recorded permanently in each published version's `_npmUser` metadata,
username and account email included, and is listed as the package maintainer. Publish from the
account you want associated with the package publicly.

`npm run smoke:mcp-server` is the gate that this artifact runs outside an editor: it packs the
package, installs the tarball into an empty temp directory, starts the server from there with plain
`node`, and tests it with the MCP SDK's client. The tests are in `mcp/test/smoke/`, a Vitest project
of their own, and need `npm run build` first. Keep the bundle format CommonJS — the server reads its
board HTML through `__dirname`.

Packaged artifacts are gitignored and grouped by release channel:

- `dist/vscode/taskplanner-<version>.vsix`
- `dist/codex/taskplanner-codex-skills-<version>/`
- `dist/codex/taskplanner-codex-skills-<version>.zip`

Run `npm run package` or `npm run package:codex-skills` after the latest commit. The Codex package command creates both the inspectable plugin root and the upload-ready ZIP with portable archive paths.

For a clean local Cursor test on Windows:

```powershell
$cursorPluginTarget = Join-Path $env:USERPROFILE '.cursor\plugins\local\taskplanner'
if (Test-Path -LiteralPath $cursorPluginTarget) {
  Remove-Item -LiteralPath $cursorPluginTarget -Recurse -Force
}
Copy-Item -LiteralPath 'views\cursor' -Destination $cursorPluginTarget -Recurse
```

## Project Structure

One folder per harness on a shared core. A harness imports only `src/core/` and itself, which
`eslint.config.js` enforces; duplicating code between harnesses is fine. Each folder has a short
`CLAUDE.md` for whoever works in it.

```
src/core/           # Domain library: models, parser, serializer, stores, config. No harness code.
test/core/          # Vitest tests for the core
mcp/                # MCP server (src/server.ts) and the npm package @smekai/taskplanner
views/
├── vscode/         # VS Code / Cursor extension (src/, test/); manifest is the root package.json
├── mcp-app/        # Board UI inside MCP hosts (browser), built into each plugin's ui/
├── claude/         # Claude Code plugin: manifest, skills, hooks/ + mod/ (board pane), built files
├── cursor/         # Cursor plugin: manifest, mcp.json, skills, rules, commands, built files
└── codex/          # Codex plugin: manifest, .mcp.json, skills, built files
dist/               # Generated output (extension bundle and release packages)
```

Marketplaces copy only a plugin's own folder, so each of `views/{claude,cursor,codex}/` carries its
own `dist/mcp-server.js` and `ui/board/index.html`, committed. The root marketplace manifests
(`.claude-plugin/`, `.cursor-plugin/`, `.agents/plugins/`) point at those folders.

## Architecture Decisions

- **Core is harness-free** — `src/core/` imports no harness and no VS Code API (lint-enforced), so it can be reused for a JetBrains plugin or CLI later. Code only one harness needs lives in that harness.
- **Regex-based parsing** — no YAML dependency; the markdown format is simple enough for regex.
- **Single file per state** — one `.md` file per board column (BACKLOG.md, NEXT.md, etc.). Scales well for typical project task counts.
- **Config in `.tasks/config.json`** — stores operational metadata (next ID, settings).

## Config Reference

Project configuration lives in `.tasks/config.json`:

```json
{
  "version": 4,
  "taskplannerVersion": "<version>",
  "idPrefix": "TASK",
  "nextId": 1,
  "states": [
    { "name": "Backlog", "fileName": "BACKLOG.md", "order": 0 },
    { "name": "Next", "fileName": "NEXT.md", "order": 1 },
    { "name": "In Progress", "fileName": "IN_PROGRESS.md", "order": 2 },
    { "name": "Done", "fileName": "DONE.md", "order": 3 },
    { "name": "Rejected", "fileName": "REJECTED.md", "order": 4 },
    { "name": "Recurring", "fileName": "RECURRING.md", "order": 5 }
  ],
  "priorities": ["P0", "P1", "P2", "P3", "P4"],
  "tags": [],
  "insertPosition": "top",
  "aiPlanRequired": true,
  "readmeAttribution": true
}
```

| Field | Description |
|-------|-------------|
| `version` | Task-file schema version; independent from the installed application version |
| `taskplannerVersion` | Installed TaskPlanner version that last completed managed-project synchronization |
| `idPrefix` | Prefix for task IDs (e.g. `TASK` → `TASK-001`) |
| `nextId` | Persistent next ID; advance it when manually adding tasks or merging task files |
| `states` | Task board columns with file mappings |
| `priorities` | Available priority levels |
| `insertPosition` | Where new tasks are added: `top` or `bottom`. Beyond the insertion point, order within a file carries no meaning |
| `archiveDoneAfterDays` | Optional. Done tasks and work log entries older than this many days move to `.tasks/archive/` |
| `aiPlanRequired` | Whether AI agents must write a `### Plan` before coding |
| `readmeAttribution` | Whether future managed updates may add the voluntary attribution block to an existing root README |

Before a new task gets its ID, TaskPlanner looks for IDs in every state file and the archive and
raises a lagging `nextId`, so a git merge that brings back a lower counter can't hand out an ID
twice. Migrations persist on writes, while read-only MCP calls leave the config unchanged. When you
add a task by hand, raise `nextId` as well: agents without the tools rely on it.

## Testing

- **Unit tests** — run `npm test` (Vitest). It runs `test/**/*.test.ts` for the core, `views/vscode/test/*.test.ts` for the extension and `views/claude/mod/test/*.spec.ts` for the mod.
- **Claude Code mod** — the source lives in `views/claude/mod/src/`, beside the ship folders `views/claude/plugin/` (directory skills) and `views/claude/full/` (marketplace: built mod, MCP server, board). Both folders hold only what ships (Anthropic's directory refuses sources, tests and agent notes in them). Each `$` call sits in a top-level function that takes `$` whole, and each `on(...)` registration is one line with a named handler, the form the directory's validator follows. Button presses, typing and picks are answered by the `ui.press`, `ui.input` and `ui.select` hooks, routed by element key, so the view's element handlers are a no-op and no closure captures `$` apart from the two polling timers. `register.ts` is the only file that touches the mods API (`$`). `boardModel.ts`, `boardReader.ts` and `paneView.ts` are pure, so Vitest covers them; `views/claude/mod/tsconfig.json` type-checks the mod without Node types, as it runs. The mod reads `.tasks/` itself with the core parser (`$.fs` needs no tool permission) and writes only through the MCP server's `taskplanner_move` and `taskplanner_create`, called from its `ui.press` and `ui.input` hooks. `npm run build` bundles the mod unminified into `views/claude/full/hooks/register.js`, so `claude plugin validate` can scan it and users can audit it. `npm run validate:claude-plugin` runs `claude plugin validate` on both ship folders and the kit test (`views/claude/mod/test/pane.test.ts`, run against a temporary copy of `views/claude/full`) against Claude Code itself (set `CLAUDE_BIN` if `claude` is not on PATH). To try the pane, run `claude --plugin-dir views/claude/full` in this repository and then `/taskplanner:board` or `/taskboard`. For the Desktop Code tab, add the full plugin folder to `CLAUDE_CODE_PLUGIN_DIRS` in `~/.claude/settings.json`'s `env`, or install from this repository as a local marketplace.

## Code Style

The project uses ESLint and Prettier. Run `npm run lint` and `npm run format` before submitting a PR.

Beyond the mechanical part: **a comment is a signal that the code is not clear enough yet.** Before
writing one, try to make it unnecessary — name the function after the comment, extract the condition
into a named predicate, split the branch out. Names and types stay true as the code changes;
comments drift away from what the code does.

Avoid comments that restate the code, doc blocks on every exported symbol, section banners, and
rationale that belongs in the commit message, `CHANGELOG.md`, or a task's `### Plan`. Keep the
occasional one-line note where the code must stay non-obvious — a workaround for an external bug, a
deliberate deviation from an API contract, an output format that must match byte-for-byte.

Comments are welcome in tests, where a name plus a short note explains the failure a case guards
against better than a comment beside the code it guards.

This is enforced, not merely advised: `npm run lint` runs `scripts/code-standard/check-comments.cjs`, which fails
the build on any comment in `src/`, `mcp/src/`, `views/vscode/src/`, `views/mcp-app/` and `views/claude/mod/src/`; tests are exempt. Machine directives (`eslint-disable`,
`@ts-expect-error`, `prettier-ignore`) are exempt. When a comment really is the right answer,
prefix it with `WHY:` and state the reason; the check reports how many such comments exist, so the
exceptions stay countable and reviewable.

## Pull Requests

1. Create a feature branch from `main`
2. Make your changes with tests where appropriate
3. Ensure `npm test` and `npm run lint` pass
4. Open a PR with a clear description of what changed and why

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
