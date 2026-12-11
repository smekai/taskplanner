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

## TASK-102 — 2026-12-11
**What:** The directory `plugin.json` loses `homepage`, `commands` and the `.tasks/` path in its description; the static check scans the whole manifest.
**Decisions:** Skills only goes to the directory, the UI waits for Verified (TASK-100). The portal's finding named only `plugin.json`, so the manifest is the one change; no appeal yet.
**Outcome:** Check for new commits in the portal after merge; if it refuses `plugin.json` again, appeal.

---

## TASK-101 — 2026-12-10
**What:** The skills-only Claude directory package is trimmed to pass the portal's text check, and a static check now guards against the flagged words.
**Decisions:** The split stays (PR #60 closed): the UI is a `.js` mod, which only a Verified organization can list. The directory skills manage only `.tasks/`; each Claude folder keeps its own skills.
**Outcome:** Re-validate in the portal after merge.

---

## TASK-088 — 2026-12-04
**What:** Epic closed: TaskPlanner 3.1 with recurring tasks shipped (phases A–G: TASK-087, 089–094).
**Outcome:** 3.1.0 on VS Code Marketplace, Open VSX and npm, tagged `v3.1.0`; directory listings continue in TASK-099 (Codex, Cursor) and TASK-098 (Claude).

---

## TASK-093 — 2026-12-04
**What:** Docs for recurring tasks on every surface, release 3.1.0 from `bed3a16`, hand checks in Claude, VS Code, Cursor and Codex, then publishing.
**Decisions:** Publish only after checking each host by hand; close with the scope narrowed to what shipped, and move the public directory listings out (TASK-099 for Codex and Cursor, TASK-098 for Claude).
**Outcome:** VS Code Marketplace, Open VSX and npm on 3.1.0; repository marketplaces read `main`; tag `v3.1.0` and its GitHub Release at `bed3a16`.

---
