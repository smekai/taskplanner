# Rejected

## TASK-096: Type the Claude mod kit test so lint has no warnings
**Priority:** P3 | **Tags:** testing, refactor | **Epic:** 3.2
**Updated:** 2026-12-28 14:59

Deferred from the TASK-094 quality pass. `views/claude/mod/test/pane.test.ts` has the only two lint warnings in the repo (`@typescript-eslint/no-explicit-any` on the mod kit's `on` and `$`). The kit's types live in a gitignored folder, so the file is not typechecked either.

Give the kit a small local type for what the test uses (mount, press, the engine handle) and drop the `any`s. Done looks like: `npm run lint` reports 0 warnings and `npm run validate:claude-plugin` still passes.

### Plan

Merged into TASK-062 (part 2) on 2026-12-28.

---
## TASK-112: Claude pane: one state object instead of 28 module variables
**Priority:** P2 | **Tags:** ui, refactor | **Epic:** 3.2
**Updated:** 2026-12-28 12:41

Finding 17 of the architecture review (TASK-107).

`views/claude/mod/src/register.ts` keeps the pane's state in 28 module-level `let` variables, and each handler changes some of them. Which combinations are possible (a draft, an open task, a missing board, a refresh in progress) can only be found by reading all handlers.

- Put the state and its changes into a pure module without `$`, so Vitest can test the transitions.
- Keep the form the plugin directory's validator needs: `$.noun.method(...)` written in full, `$` passed only to top-level functions, one-line `on(...)` registrations (`views/claude/CLAUDE.md`).

**Done when** `register.ts` holds only calls to `$` and one state object, and the kit test passes unchanged.

### Plan

Merged into TASK-113 (step 4) on 2026-12-28: all refactoring of 3.2 is one task.

---
## TASK-111: Split taskStore.ts and the MCP server.ts by responsibility
**Priority:** P2 | **Tags:** core, refactor | **Epic:** 3.2
**Updated:** 2026-12-28 12:41

Finding 16 of the architecture review (TASK-107). Easier after the lazy loading of Done and Rejected is gone.

- **`src/core/store/taskStore.ts`** reads the board, changes it and archives it. Archiving is the first part to take out: it needs only the Done tasks, the work log and the archive files. Reading and changing can follow.
- **`mcp/src/server.ts`** registers eight tools in one file. One module per tool, with the shared schemas and answers beside them.

Behaviour stays the same. `TaskStore` keeps its public methods, and every change still goes through `TaskStore.change`, so nothing writes outside the lock.

### Plan

Merged into TASK-113 (step 2) on 2026-12-28: all refactoring of 3.2 is one task.

---
## TASK-110: Drop the lazy loading of Done and Rejected
**Priority:** P3 | **Tags:** core, refactor
**Updated:** 2026-12-28 12:41

Finding 15 of the architecture review (TASK-107).

`TaskStore` reads Done and Rejected only on demand. Measured on 2026-12-27: opening a board with a 340 KB `DONE.md` takes 7.6 ms with everything and 4.2 ms without. VS Code loads everything on each change anyway, to look for duplicates. The price is a second state for every state file (`deferredUnloadedStates`, `deferredSectionCounts`, `ensureStateLoaded`, display counts) in the store, the VS Code panels and the Claude pane.

- **Decide first:** `isDeferredStateName`, `ensureStateLoaded` and `isStateDeferredUnloaded` are public API of `@smekai/taskplanner`. Either keep them as thin leftovers, or do this in the next major version.
- `include_completed` of `taskplanner_board_visual` has to keep its meaning for the board in MCP hosts.

**Done when** the store has one way to hold a state, and the measurements are repeated.

### Plan

Merged into TASK-113 (step 1) on 2026-12-28: all refactoring of 3.2 is one task. The public API names stay as thin leftovers.

---
## TASK-109: VS Code webviews: scripts and styles in real files, checked by types and lint
**Priority:** P2 | **Tags:** ui, refactor | **Epic:** 3.2
**Updated:** 2026-12-28 12:41

Finding 14 of the architecture review (TASK-107).

`kanbanHtml.ts`, `taskListHtml.ts` and `taskDetailHtml.ts` hold their browser scripts and most of their styles inside template strings, so neither TypeScript nor ESLint sees them, and only a browser shows a mistake. `views/mcp-app` already has real `.ts` and `.css` files that esbuild puts into one page.

- Move the scripts and styles out, one page at a time, with `sharedUi.ts` first.
- Keep the nonce-only CSP and the state that survives a re-render (`keepViewStateScript`).
- `views/vscode/test/panels.test.ts` covers the messages between the page and the extension; keep it passing.

**Done when** no webview script lives in a string, and the build output still ships as one extension bundle.

### Plan

Merged into TASK-113 (step 3) on 2026-12-28: all refactoring of 3.2 is one task.

---
## TASK-064: Write only the part of a state file that changed
**Priority:** P2 | **Tags:** core | **Epic:** 3.2
**Updated:** 2026-12-26 14:38

**3.2 scope (TASK-103, phase D): part 2 only**, appending a new section. Part 3 stays out: it changes the order of tasks on every edit and needs its own decision. When part 2 ships, move part 3 to its own task or drop it.

Every board write rewrites the whole state file. `serializeBoard` copies the bytes of unchanged tasks verbatim, but it still copies them, and `writeFileAtomic` then writes the file from scratch.

Real sizes, which is what settles this:

    this repository   .tasks/DONE.md      84 KB
    isotopy           .tasks/DONE.md     336 KB, growing per completed task
    isotopy           .tasks/NEXT.md      33 KB

I underestimated this earlier by reasoning about a 40 KB file. Moving one task to Done in Isotopy rewrites 336 KB to add about 2 KB, and the file only grows.

## Three parts, increasing in cost and risk

### 1. Do not write when nothing changed

**Done in 3.0 by TASK-077** (commit ef92791): `prepareState` marks a byte-identical result `isUnchanged` and `commitWrites` skips it, covered in `test/core/fileStore.test.ts`. TASK-092 confirmed it. This task keeps parts 2 and 3.

### 2. Append a section instead of rewriting the file

Adding a task to a state file needs no cut: the section is not in the file yet. `createTask`, and a `moveTask` into its destination, are pure appends. Open the file, seek to the end, write the section.

This is where the 336 KB lives: **an append that writes 2 KB instead of 336 KB**, with no change to the order of anything and nothing to decide. It is the largest win in the task and the cheapest to reason about.

### 3. Cut and append for an edited section

Proposed: to change a task, remove its section and write the new version at the end of the file.

This removes the problem that blocks a naive in-place patch — a new section is almost never the same length as the old one, so patching in place would mean shifting the whole tail. Appending sidesteps the length entirely.

A regular file still cannot have bytes removed from the middle, so the cut costs a write of everything after the section plus a truncate. Average saving is about half the file; a task at the end saves nearly all of it, a task at the top saves nothing.

**The good part, which is the point of the design:** after one edit the task sits at the end, so every further edit to it is cheap. That matches how the board is actually used — an agent touches one task repeatedly (move to In Progress, add a plan, update, move to Done) while everything else stays still.

## What this costs, and the decision it needs

**The order of tasks in the file changes on every edit.** That is invisible under the default `priority` sort, but two things do depend on file order:

- `sortBy: 'file'` is a real option in `taskFilter.ts` and means "show them in the order the file has them"
- drag-and-drop in the task list calls `reorderTaskToIndex`, which exists only to let someone choose that order

So a person could drag a task into place, edit it, and watch it jump to the bottom. `CLAUDE.md` already says order within a file carries no meaning beyond the insertion point, which argues the other way. Deciding this is the first step of part 3, not an implementation detail of it.

**Atomicity.** `writeFileAtomic` writes a temporary file and renames it, so a crash leaves either the old file or the new one. Appending and truncating in place give that up: an interruption can leave a half-written section, and a board is edited by a person and an agent at the same time. Mitigations to weigh: append the new section before cutting the old one, so an interruption leaves a duplicate id — which the duplicate detector already handles — rather than a lost task.

## Groundwork already in place

- `splitSections` computes each section's byte offsets and currently throws them away. Carrying `[start, end)` on `RawSection` is a small change.
- `sameTask` already answers which tasks did not change.
- `FileStore.prepareState` / `commitWrites` already separate deciding what to write from writing it, which is where an append or a partial write would slot in.

## Verification

- The byte-identity invariant in `roundTrip.test.ts` must keep passing: whatever the write path does, reading a board and writing it back unchanged returns the same bytes.
- For part 3, if it is taken: a test that an interruption between the append and the cut leaves the task findable rather than lost.

### Plan

**Rejected by the user on 2026-12-26, parts 2 and 3, after measuring. No code was written.**

- **There is nothing to win.** Median of 25 runs on Windows, SSD:

  | DONE.md | Rewrite the file | Append 2 KB | Read, parse, serialize | Whole move to Done |
  | --- | --- | --- | --- | --- |
  | 40 KB | 0.59 ms | 0.16 ms | 0.55 ms | 3.2 ms |
  | 336 KB | 0.74 ms | 0.15 ms | 1.9 ms | 6.0 ms |
  | 1000 KB | 1.06 ms | 0.16 ms | 4.4 ms | 11.6 ms |

- **Part 2 would never run on our boards.** The task assumed that a new section goes to the end of the file. `insertPosition` is `top` by default and on every board here, so it goes to the start.
- Appending would also give up the atomic write: an interruption could leave half a section.
- The real problem of the write path is losing other people's edits, and that is in TASK-107.

---
