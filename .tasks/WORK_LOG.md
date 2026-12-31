# Work Log

Top-level trace of completed work and key decisions. One entry per task moved to Done — newest at top. Keep entries short (3–5 lines); detailed steps stay in each task's `### Plan` in `DONE.md`. Older entries live under `.tasks/archive/`.

**Entry template** (insert after this header, before existing entries):

```markdown
## TASK-### — YYYY-MM-DD
**What:** One-line summary of what was delivered.
**Decisions:** Key choices made and why (skip if none).
**Outcome:** Result or follow-ups (skip if obvious from What).

---
```

---

## TASK-119 — 2026-12-30
**What:** The code standard and its checks can be copied into other repositories; gamx, Isotopy and ShareTravel are next.
**Decisions:** Copies with one source here, not an npm package, while there are four repositories. Old findings are frozen per file and may only shrink. The nano-function rule stays an error everywhere, as the user wants.
**Outcome:** The comment check now sees JSX and empty blocks, and found one comment it had missed.

---

## TASK-114 — 2026-12-29
**What:** Made the tree cheaper for an agent to read: truthful guides, typechecked tests, typed lint, parsing instead of casts, and checks for nano-functions and call depth.
**Decisions:** Type predicates stayed, because inlining them loses narrowing. `register.ts` and `paneView.ts` keep named depth exceptions (9 and 6). Shared rules moved to `docs/AI_CODE_STANDARD.md`.
**Outcome:** 749 tests, up from 744. Bundles grew: extension 155554→158301, MCP 249940→252588, Claude pane 69598→70887. Deferred: TASK-115, TASK-116, TASK-117, TASK-118.

---

## TASK-113 — 2026-12-29
**What:** Refactored the whole codebase: small functions, flat conditions, no duplication. 76 places were over the limits, none is now, and the limits are lint errors.
**Decisions:** Done and Rejected are read like every other state, 3 ms more on a large board for one state less to think about. VS Code pages stay inlined, bundled from real files, so a redraw does not flicker and the CSP stays nonce-only. No DOM library for tests: rules moved out of the pages, and old and new pages were compared in a browser.
**Outcome:** Three pull requests. Review found two mistakes of the first one, on boards with 100,000 tasks; both have tests. The real hosts are checked by hand in TASK-106.

---

## TASK-062 — 2026-12-29
**What:** The smoke test of the npm package runs under Vitest and in CI, and lint has no warnings and accepts none (TASK-096 merged in).
**Decisions:** The SDK's client instead of our own: it hands the server a short list of safe variables, where the old script stripped known ones and missed `CLAUDE_PROJECT_DIR`. The tests use temporary boards only, never this repository's.
**Outcome:** 72 named tests, about 4 s on Windows. TASK-113 is next, with these tests behind it.

---

## TASK-107 — 2026-12-27
**What:** Reviewed the whole solution and fixed what the user picked: several agents, VS Code and an editor can change one board without losing each other's work, and 13 of the 17 findings are closed.
**Decisions:** A lock file plus a check before writing. The check alone lost almost as many tasks as before, and a checksum in `config.json` has the same gap. A lock is taken over only when its owner is dead, never by age. A broken `config.json` stops a change instead of being replaced by defaults.
**Outcome:** The larger reshapes are TASK-109 to TASK-112. The views were checked in a browser with stand-ins, not in the real VS Code.

---

## TASK-081 — 2026-12-26
**What:** Codex users get the MCP tools without the repository plugin: one `codex mcp add` command, or **Write .codex/config.toml** in the Setup menu.
**Decisions:** The table is only appended, and `smol-toml` checks the file before and after, because patterns over the text missed valid spellings (review of PR #66). A file that can't be extended is left alone. The public skills don't mention the server.
**Outcome:** Checked with Codex 0.163 on Windows only. The server in the Codex directory waits for OpenAI (TASK-108).

---

## TASK-105 — 2026-12-26
**What:** An MCP call with a `workspace_root` searches only that folder and its parents, and fails with a clear error when there is no board.
**Decisions:** A folder that doesn't exist is refused as well, so a removed worktree doesn't lead to the board of the repository around it.

---

## TASK-104 — 2026-12-25
**What:** Recording a run of a recurring task changes no tracked file: runs live in `.tasks/local/RUNS.md`, ignored through `.tasks/.gitignore`.
**Decisions:** a local markdown file with one line per run (the user preferred it to JSON lines), so it reads like the rest of the board and an agent without tools can add a line; `RECURRING.md` stays in git because the tasks are shared and only their runs are local; runs are only appended, so several agents need no lock and an unreadable line survives; the last 50 runs are shown. The release watch no longer commits its runs.
**Outcome:** 3.1 boards move their history on the first recorded run. Older installed versions still write to markdown; the two histories merge.

---

## TASK-098 — 2026-12-25
**What:** Claude users get TaskPlanner two ways: skills from Anthropic's plugin directory (3.1.18, live since 2026-12-13) and the full plugin from the repository marketplace.
**Outcome:** The full plugin returns to the directory after Verified (TASK-100). The README and install guide still say "not listed yet"; TASK-106 fixes that.

---

## TASK-085 — 2026-12-25
**What:** The user published the 3.1 announcement on LinkedIn.

---
