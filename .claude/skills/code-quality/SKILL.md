---
name: code-quality
description: TaskPlanner's code standard and its quality pass. Shared rules live in docs/AI_CODE_STANDARD.md. This skill keeps the repository specifics - harness boundaries, dates, board writes, the public API, and the quality pass - and applies whenever code or tests are written, refactored or reviewed here.
---

# TaskPlanner code standard and quality pass

Shared rules for instructions, tests, types, functions and call chains are in `docs/AI_CODE_STANDARD.md`. Read that file first. This skill does not repeat those rules. It records only what is specific to this repository.

- **Writing or reviewing code and tests:** follow the shared standard, then the repository rules below.
- **A quality pass** (before a release, a tech-debt review): the pass at the end measures the code, ranks the findings and fixes the accepted ones.

The rule ids (A1–A9) come from the Isotopy standard and keep their numbers, so a finding reads the same in both repositories.

## Repository rules

### Simplicity first

- **Smallest correct change.** Solve exactly what the finding needs. No repo-wide rewrite, no speculative abstraction.
- **Replace, don't accumulate.** A new approach deletes the old one in the same change. A replacement that adds lines means the old thing is still there.
- **A replacement keeps what the old code accepted.** If a shared parser accepts less than the local one did, widen the shared one or keep the case.

### A1 — Comments are a smell

Source files carry almost no comments. `npm run lint` fails on them outside tests. The survivors are `WHY:` lines for intricate local logic. A design rationale goes to the task Plan or a `CLAUDE.md`. The keep/remove list is the `comment-hygiene` skill.

### A2 — SOLID; depend on interfaces

`TaskStore` receives `ConfigManager` and `FileStore`. No barrel files beyond `src/core/index.ts`.

### A3 — Fat domain, thin edges

`src/core/` is the domain; `mcp/` and `views/*` are edges.

- **Pure core:** `model/`, `parser/`, `util/`, `filter/`, `view/`, `ai/` — no I/O.
- **I/O core:** `store/`, `config/`.
- **Edges map, they don't decide.** A rule about tasks belongs in core.
- **A new core constraint reaches every edge's UI.**

### A4 — Long-running work is a workflow

Not applicable today. Recurring tasks are run by an external scheduler and recorded through `taskplanner_record_run`.

### A5 — Classes where there is state or a lifecycle

`TaskStore` and `ConfigManager` own mutable state. A class with no state should be functions.

### A6 — Name the shapes

A literal repeated twice exists once, named, including state names and file names.

### A7 — Lean on the types

- `config.json` is parsed in `ConfigManager`, board markdown in the parser, MCP input by its zod schema.
- `as` is an error in `src/core` and `mcp/src`. DOM code in the views may assert an element.
- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `noPropertyAccessFromIndexSignature` are on.

### A8 — Evidence lives in Markdown

The why of a decision goes to the task Plan, the WORK_LOG, a folder `CLAUDE.md`, or `docs/`.

### A9 — Judge a change by its tier

- **Backend:** `src/core/`, `mcp/`.
- **Frontend:** webviews render HTML from real `.ts` page files under `views/vscode/src/pages/`. A re-render keeps scroll, focus, selection and expanded groups.

### Errors and cross-platform

- A `catch` reports or is the answer. A silent catch is only a missing file or a probe that found nothing.
- Paths use `path.join` / `path.resolve`. Deletes in teardown use `maxRetries`.

### Call shape in this repository

`scripts/code-standard/check-call-shape.cjs` enforces the shared nano-function and depth rules. Named hook handlers in `views/claude/mod/src/register.ts` stay, because the Claude plugin validator requires one-line registrations. Two files currently sit above the in-file depth of 5 and have named exceptions in `code-standard.json`: `register.ts` at 9 and `paneView.ts` at 6. Those numbers may only shrink.

`runPress` in the Claude pane may keep `eslint-disable-next-line complexity`.

## Testing rules for this repository

The shared test rules apply. Here, banners are required for tests that go through the store, the config or the server. Parser, cron and grammar tests are exempt.

- Component tests go through the real store and a temp directory, or through the MCP server over stdio.
- Tests live in `test/` and each view's `test/`, never beside the source.
- A test never touches the developer's real board.

## Rules that are not findings

- Duplication between harnesses is accepted. A harness imports only `src/core/` and itself.
- Exports from `src/core/index.ts` are the public API. An unused export is not dead code.
- Hand-written date and cron code in `src/core/util/time.ts` and `cron.ts` stays.

## Quality pass

Two phases: analyse (read-only), then improve (only what the user accepted). Never mix them.

Scope by default is everything since the last release tag, plus hotspots. Built files are out of scope: `dist/`, `mcp/dist/`, `views/*/dist/`, `views/claude/full/` built files.

### Phase 1: analyse

Do not run `npm run build` in the working tree. Commit or stash first.

```bash
npm run check
```

Record the test count, and bundle sizes from a throwaway worktree of `HEAD`:

```bash
base="$(mktemp -d)/baseline"
git worktree add --detach "$base" HEAD
(cd "$base" && npm ci && npm run build && wc -c dist/extension.js mcp/dist/mcp-server.js views/claude/full/hooks/register.js)
git worktree remove --force "$base"
```

Then measure with the repo's own tools only:

```bash
npx tsc -p tsconfig.json --noEmit --noUnusedLocals --noUnusedParameters
git grep -n "eslint-disable" -- "*.ts" ":!**/dist/**"
git grep -nE "as any|: any\b|as unknown as|@ts-(ignore|expect-error)|eslint-disable" -- "*.ts" ":!**/dist/**"
```

Project invariants:

- Dates are UTC and only `src/core/util/time.ts` formats or parses them.
- Board files are written atomically. A `writeFileSync` in `src/core` outside `atomicWrite.ts` is a config or a first-time file.
- Parser or serializer changes keep `test/core/roundTrip.test.ts` passing, and a new task field is in `sameTask`.
- State names are not hard-coded in several places.
- `src/core/` has no `process.env`, console output, or host-specific paths.

Read the diff against the shared standard and the repository rules. Write ranked findings into the task Plan, most valuable first. Stop and ask which groups to do.

### Phase 2: improve

- One finding per commit. Behaviour stays the same. Public API in `src/core/index.ts` stays.
- After each commit: `npm run build && npm run check`, plus `npm run smoke:mcp-server` when `mcp/` or core changed.
- At the end, compare with the baseline: test count, bundle sizes, no lint warnings.
- Trim the task Plan, and add a CHANGELOG line only if users notice something.
