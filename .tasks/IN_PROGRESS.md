# In Progress

## TASK-106: 3.2 docs, quality pass and release on every store
**Priority:** P1 | **Tags:** docs, ci | **Epic:** 3.2
**Updated:** 2026-12-31 08:03

Phase H of TASK-103. Last in the epic, after phases A–G.

- **Quality:** a short `/code-quality` pass over what changed after TASK-107, which reviews the whole solution.
- **Docs already out of date:** `docs/CODEX_PLUGIN_SUBMISSION.md` links to `learn.chatgpt.com/docs/submit-plugins`, which returns 404. The current pages are under `developers.openai.com/plugins/`. (The wording about Anthropic's plugin directory was fixed with TASK-081.)
- **Changelog:** a `[3.2.0]` section with the date, written for users.
- **Gate:** `npm run release:check` and the `pre-review` skill.
- **Hand checks before publishing:** Claude, VS Code, Cursor and Codex, as for 3.1.
- **Publish:** VS Code Marketplace, Open VSX, npm, the three repository marketplaces on `main`, and new packages for the Claude and Codex directories. Tag `v3.2.0` and a GitHub Release.

**Done when** the daily release watch shows 3.2 on the VS Code Marketplace, Open VSX and npm, and the directory packages are submitted.

### Plan

- **Hand checks (2026-12-31)** on a 3.1 board with 3.1.57:
  - Codex: the whole workflow in `codex exec`, and the inline board in the app.
  - Cursor: list, Kanban, and **Build with AI** through plan, build and Done.
  - VS Code: list, Kanban, task form, the Done filter, and live updates while an agent writes.
  - Claude: the MCP tools. The pane is covered by the kit tests; the user looks at it by hand.
- **Found and fixed:** the VSIX would have carried an untracked image from the repository root and three config files. It now holds only what `files` in `package.json` lists, the same files as 3.1.0.
- **Quality:** no findings to fix. The parser and serializer give the same result as 3.1.0 on 39 real board files and 600,000 damaged fragments; no public export was removed.
- **Docs:** the current OpenAI pages, several agents on one board and what the lock does not cover, the config reference, Codex release notes, the `[3.2.0]` changelog.
- **Released:** tag `v3.2.0` on `d5cca7a` and the GitHub Release with the VSIX (2026-12-31). The three repository marketplaces read `main`.
- **Follow-ups:** TASK-120 (the open task form does not follow the board); the directory listings are TASK-099.
- **Left:** VS Code Marketplace, Open VSX and npm, published by the user.

---
