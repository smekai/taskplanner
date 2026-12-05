---
name: pre-review
description: The check every TaskPlanner pull request passes before it is created - the full release gate, then the rules Anthropic's plugin directory applies to the Claude plugin in views/claude/plugin. Run it before every `gh pr create` or request for review in this repository, and never create a PR while it fails. Commits don't need it.
---

# Pre-review: the gate before a pull request

Run this before creating a PR or asking for a review. Commits don't need it. A PR is never created while a row below fails: fix it, then run the skill again.

## 1. The gate

```bash
npm run release:check
```

It builds, type-checks, lints, runs the tests and checks the version markers. It validates the Cursor, Codex and Claude plugins; for Claude that is the directory rules, `claude plugin validate --strict` and the mod kit test. It also packs the Codex skills and smoke-tests the npm package.

It needs Claude Code 2.1.287 or later. Without it, run the parts that don't need Claude, and mark the rest as skipped:

```bash
npm run build && npm run typecheck && npm run lint && npm test && npm run validate:versions && npm run validate:claude-plugin:static
```

The build rewrites committed files: `views/*/dist/`, `views/*/ui/` and `views/claude/plugin/hooks/register.js`.
- On Windows `git status` can list a rewritten file whose content matches the commit except for line endings. For each file it lists, run `git diff --ignore-cr-at-eol --quiet -- <file>`. If that exits 0, restore the file with `git checkout -- <file>`.
- Any other change to a built file is real. Commit it, because CI compares built files with their sources.

## 2. The Claude plugin directory rules

Anthropic's plugin directory reads only `views/claude/plugin` on `main`. The plugin isn't submitted until the organization is Verified (TASK-100), but every PR keeps it ready. The rules come from three places:
- the [pre-submission checklist](https://claude.com/docs/plugins/pre-submission-checklist);
- the [submission guide](https://claude.com/docs/plugins/submit);
- the developer portal's findings on TaskPlanner's submissions.

*script* rows are checked by `npm run validate:claude-plugin:static`, which also runs in CI. *read* rows need you to look at the diff.

| Rule | How |
| --- | --- |
| The plugin folder stays `views/claude/plugin`. A submission can't change its folder: moving it means withdrawing the submission and submitting again. | read |
| `name` in `.claude-plugin/plugin.json` stays `taskplanner`, because the submission is bound to it. `license` stays set. | script (name), read (license) |
| The folder holds only what ships: no sources (`.ts`), tests (`*.test.*`, `*.spec.*`, `tests/`), configs (`tsconfig*.json`), `CLAUDE.md`, `AGENTS.md` or `.claude/rules`. | script |
| Accepted file types only: Markdown, text, JSON, YAML, and PNG, JPEG, GIF, WebP or ICO images. `.js` and `.html` are accepted only from a Verified organization. No top-level `bin/`, no symlinks. | script |
| Each file is under 256 KiB, and there are at most 512 files. | script |
| Verified organization: the `.js` and `.html` files and over 500 KiB of non-image text in total are accepted only from one. A PR can't grant this, so report it as **pending** until the portal shows the organization as Verified. | portal |
| `hooks/hooks.json` lists the mod (`./register.js`) in `modules`, and every listed module is a file in `hooks/`. Command and module paths in it and in `plugin.json`'s `mcpServers` use no variable but `${CLAUDE_PLUGIN_ROOT}`, and no `$(`, backtick, wildcard or `..`. | script |
| Mod form, so the validator can follow every `$` call: `$.noun.method(...)` written in full; `$` never aliased or destructured; `$` passed only to top-level functions; event names as string literals; each `on()` registration on one line with a named handler. | script (registrations), read (the `views/claude/mod/src/register.ts` diff) |
| Every press, input and select of the mod's own controls is answered by the `ui.press`, `ui.input` and `ui.select` hooks, routed by element key (`pressAction` in `boardModel.ts`). Element handlers are the shared no-op `ignore`, so no closure in the view captures `$`. The only closures over `$` left are the two `$.clock.every` callbacks, which can't receive it. | read (the `register.ts` and `paneView.ts` diff), kit test |
| Every hook handler names its capability parameter `$`, even when it doesn't use it (never `_engine`). | read |
| In `claude plugin validate --json views/claude/plugin`, the `calls:` note lists each `$` call "via" a top-level function, or the call sits directly in a registered handler. A call with neither comes from a closure. | read |
| No `tool.check` hook, and `$.mcp.call` takes only literal tool names. | script |
| The server bundle has no ajv remote schema and no `new Function`. | script |
| The listing icon `.claude-plugin/icon.png` is square, 512–2048 px and under 2 MB. | script |
| `README.md` has at least 40 words outside code blocks. Everything the mod does is listed in "What the board pane does", under headings that match the directory's findings: what it fetches and runs; tools it calls itself; local data it reads, and where it goes; what it reads from the conversation, and where it goes; what it puts in the prompts it submits; credentials; and the hooks table. The security scan rejects behaviour the README doesn't disclose. | read |
| No credentials anywhere in the folder. | read |
| No download-and-run command (`npx`, `bunx`, `uvx`, `pnpm dlx`, `yarn dlx`, `pipx run`) in any Markdown file; name the npm package instead. | script |
| `claude plugin validate --strict views/claude/plugin` passes. | script (in `release:check`) |

The reviewer holds two things for a look, and neither is a failure: the minified server bundle, and `node ${CLAUDE_PLUGIN_ROOT}/dist/mcp-server.js`, which the validator doesn't follow.

## 3. The report

Report every row as **pass**, **fail**, **skipped** (and why) or **pending**, plus the gate's test count.
- Any **fail** blocks the PR.
- **pending** is only for *portal* rows. A pending row doesn't block a PR. It blocks submitting the plugin to the directory, which waits until the portal shows the prerequisite met.

Put the table in the PR body under **Checks**.
