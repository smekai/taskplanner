---
name: pre-review
description: The check every TaskPlanner pull request passes before it is created - the full release gate, then the rules Anthropic's plugin directory applies to the Claude plugins in views/claude/plugin and views/claude/full. Run it before every `gh pr create` or request for review in this repository, and never create a PR while it fails. Commits don't need it.
---

# Pre-review: the gate before a pull request

Run this before creating a PR or asking for a review. Commits don't need it. A PR is never created while a row below fails: fix it, then run the skill again.

## 1. The gate

```bash
npm run release:check
```

It builds, type-checks, lints, runs the tests and checks the version markers. It validates the Cursor, Codex and Claude plugins; for Claude that is the directory rules on both packages, `claude plugin validate --strict` and the mod kit test. It also packs the Codex skills and smoke-tests the npm package.

It needs Claude Code 2.1.287 or later. Without it, run the parts that don't need Claude, and mark the rest as skipped:

```bash
npm run build && npm run typecheck && npm run lint && npm test && npm run validate:versions && npm run validate:claude-plugin:static
```

The build rewrites committed files: `views/*/dist/`, `views/*/ui/`, `views/claude/full/hooks/register.js`.
- On Windows `git status` can list a rewritten file whose content matches the commit except for line endings. For each file it lists, run `git diff --ignore-cr-at-eol --quiet -- <file>`. If that exits 0, restore the file with `git checkout -- <file>`.
- Any other change to a built file is real. Commit it, because CI compares built files with their sources.

## 2. The Claude plugin directory rules

Two folders:

- **`views/claude/plugin`** — skills-only package Anthropic's directory reads on `main` (Markdown, JSON, images; no `mcpServers`, hooks, `.js` or `.html`).
- **`views/claude/full`** — full plugin for the repository marketplace (mod, MCP server, board HTML, its own full skills). Restore it into the directory after Verified (TASK-100).

The rules come from three places:
- the [pre-submission checklist](https://claude.com/docs/plugins/pre-submission-checklist);
- the [submission guide](https://claude.com/docs/plugins/submit);
- the developer portal's findings on TaskPlanner's submissions.

*script* rows are checked by `npm run validate:claude-plugin:static`, which also runs in CI. *read* rows need you to look at the diff.

### Directory package (`views/claude/plugin`)

| Rule | How |
| --- | --- |
| The submission folder stays `views/claude/plugin`. A submission can't change its folder: moving it means withdrawing and submitting again. | read |
| `name` in `.claude-plugin/plugin.json` stays `taskplanner`. `license` stays set. No `mcpServers`. | script (name, mcpServers), read (license) |
| Skills only: no `hooks/`, `dist/`, `ui/`, sources (`.ts`), tests, configs, `CLAUDE.md`, `AGENTS.md` or `.claude/rules`. | script |
| Accepted file types only: Markdown, text, JSON, YAML, and PNG, JPEG, GIF, WebP or ICO images. No `.js`, `.html`, top-level `bin/`, or symlinks. | script |
| Each file is under 256 KiB, and there are at most 512 files. | script |
| Listing icon `.claude-plugin/icon.png` is square, 512–2048 px and under 2 MB. | script |
| `README.md` has at least 40 words outside code blocks. | script |
| The portal's text check: no Markdown or JSON file holds install or download steps, package-manager names (`npm`), variables (`$TOKEN`, `${...}`), web addresses, bare domains or emails, or names of agent and settings files (`CLAUDE.md`, `AGENTS.md`, `.cursorrules`, `.mcp.json`, `settings.json`), hook names or Claude Code options. No file holds a link, `homepage` in `plugin.json` included, and `plugin.json` names no folder path such as `.tasks/`. The portal named `plugin.json` alone when it refused the package with a `homepage`. So the directory skills work only inside `.tasks/` and don't mention the full plugin. The check matches words; if a skill truly needs one, appeal in the portal instead of rewording around it. | script |
| No credentials anywhere in the folder. | read |
| No download-and-run command (`npx`, `bunx`, `uvx`, `pnpm dlx`, `yarn dlx`, `pipx run`) in any Markdown file. | script |
| `claude plugin validate --strict views/claude/plugin` passes. | script (in `release:check`) |

Verified is not required for this package. Report the Verified row as **n/a** (directory package) until TASK-100 restores the full plugin.

### Full plugin (`views/claude/full`)

| Rule | How |
| --- | --- |
| Marketplace `source` in `.claude-plugin/marketplace.json` points at `./views/claude/full`. | read |
| `name` stays `taskplanner`. `mcpServers.taskplanner` is present. | script |
| Folder holds only what ships: no sources, tests, configs or agent notes. | script |
| Accepted types include `.js` and `.html` (repository marketplace only until Verified). No top-level `bin/`, no symlinks. Each file under 256 KiB. | script |
| `hooks/hooks.json` lists `./register.js` in `modules`. Command and module paths use no variable but `${CLAUDE_PLUGIN_ROOT}`, and no `$(`, backtick, wildcard or `..`. | script |
| Mod form: `$.noun.method(...)` written in full; `$` never aliased; `$` passed only to top-level functions; each `on()` registration on one line with a named handler. | script (registrations), read (`views/claude/mod/src/register.ts` diff) |
| Presses, inputs and selects are answered by `ui.press`, `ui.input` and `ui.select`, routed by element key. Element handlers are the shared no-op `ignore`. | read (`register.ts`, `paneView.ts`), kit test |
| Every hook handler names its capability parameter `$`. | read |
| In `claude plugin validate --json views/claude/full`, each `$` call is "via" a top-level function or sits in a registered handler. | read |
| No `tool.check` hook, and `$.mcp.call` takes only literal tool names. | script |
| The server bundle has no ajv remote schema and no `new Function`. | script |
| Full README lists everything the mod does under the directory finding headings. | read |
| No credentials; no download-and-run commands in Markdown. | read / script |
| `claude plugin validate --strict views/claude/full` and the mod kit test pass. | script (in `release:check`) |

Each Claude folder keeps its own skills: `views/claude/full/skills` has the full text (agent-instruction blocks, README attribution, upgrade checks); `views/claude/plugin/skills` is the trimmed directory text. Change both when a workflow changes.

## 3. The report

Report every row as **pass**, **fail**, **skipped** (and why), **n/a** or **pending**, plus the gate's test count.
- Any **fail** blocks the PR.
- **pending** is only for *portal* rows that still block directory submission of the full plugin (TASK-100).
- **n/a** is fine for Verified while the directory package stays skills-only.

Put the table in the PR body under **Checks**.
