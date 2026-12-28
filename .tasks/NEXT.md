# Next

## TASK-113: Refactor the whole codebase: small functions, flat conditions, no duplication
**Priority:** P1 | **Tags:** refactor, core, ui | **Epic:** 3.2
**Updated:** 2026-12-28 14:59

All code refactoring of 3.2 in one task: bring the hand-written code to the usual standards (Martin Fowler, *Refactoring*). TASK-107 reviewed the architecture and fixed bugs; it did not reshape the code. TASK-109, TASK-110, TASK-111 and TASK-112 are merged in here. Behaviour, the board format and the public API of `@smekai/taskplanner` stay the same.

### Measured on 2026-12-28
ESLint over `src`, `mcp/src`, `views/vscode/src`, `views/claude/mod/src` and `views/mcp-app`, tests left out. 76 places are over the limits below: VS Code 40, core 20, Claude pane 10, MCP server 4, MCP app 2.

| Limit | Places over it | Examples |
| --- | --- | --- |
| Function up to 50 lines | 20 | `kanbanHtml` 468, `taskListHtml` 435, `taskDetailHtml` 389, `getWebviewHtml` 202, `activate` 123, `buildInstructionContent` 121 |
| Cyclomatic complexity up to 10 | 21 | `runPress` 22, `serializeTask` 18, `sameTask` 18, `TaskListPanel.handleMessage` 18, the MCP update handler 16, `parseCron` 15 |
| Blocks nested up to 2 deep | 25 | `KanbanPanel.update` and `TaskListPanel.update`, 4 deep |
| Up to 4 parameters | 6 | `utcDate` 6, `dispatch`, `registerInitCommand` |
| No nested ternaries | 4 | `taskFilter.ts`, `runLogFile.ts`, `cron.ts`, `paneView.ts` |

Copied blocks are few and short: the message cases both VS Code panels share, the sort menu in `kanbanHtml` and `taskListHtml`, the task fields of create and update in `mcp/src/server.ts`, and the options of `filterAndPaginate` and `groupTasks`. Logic that repeats in different words has to be found by reading.

### Steps, in order
1. **One way to hold a state (was TASK-110).** `TaskStore` reads Done and Rejected only on demand, which saves 3.4 ms on a 340 KB `DONE.md` and costs a second state for every state file (`deferredUnloadedStates`, `deferredSectionCounts`, display counts) in the store, the VS Code panels and the Claude pane. Drop it. The public names `isDeferredStateName`, `ensureStateLoaded` and `isStateDeferredUnloaded` stay as thin leftovers until the next major version. `include_completed` of `taskplanner_board_visual` keeps its meaning.
2. **Split by responsibility (was TASK-111).** `src/core/store/taskStore.ts`: archiving comes out first, then reading and changing. `mcp/src/server.ts`: one module per tool, with the shared schemas and answers beside them. Every change still goes through `TaskStore.change`, so nothing writes outside the lock.
3. **VS Code webviews in real files (was TASK-109).** Scripts and styles leave the template strings, one page at a time, `sharedUi.ts` first, as `views/mcp-app` already does. Keep the nonce-only CSP and the state that survives a re-render. The extension still ships as one bundle.
4. **Claude pane state (was TASK-112).** One state object in a pure module without `$` instead of 28 module variables in `register.ts`, with its transitions tested in Vitest. Keep the form the plugin directory's validator needs (`views/claude/CLAUDE.md`); the kit test passes unchanged.
5. **Everything still over the limits, and the repeated logic.**
6. **The limits become ESLint errors** in `npm run lint`.

### Techniques
- **Long function:** Extract Function until each one does one thing at one level of detail.
- **Nested conditions:** guard clauses, Decompose Conditional, a named predicate instead of a compound `if`.
- **Many `if`s or cases over one value:** a lookup table or a discriminated union. Panel messages become typed unions, so the `msg.x as string` casts go away.
- **Duplication:** one named function inside core or inside a harness. Copies between harnesses stay; that is the repository's rule.
- **Long parameter list:** a named options object.
- **Names:** rename what needs reading twice.

### Rules
- One refactoring per commit, tests green after each. Code without a test gets one first, checked by breaking the code.
- No splitting for the number alone: a flat exhaustive `switch` (`runPress`) or a flat comparison (`sameTask`) may stay, with an ESLint exemption on that function.
- The bundles must not grow noticeably.

**Done when** no webview script lives in a string, the store has one way to hold a state, the limits are ESLint errors and lint passes, every exemption is listed in the done-summary with its reason, and the release gate passes.

---
## TASK-062: Test tooling: the smoke test under Vitest, and a typed Claude kit test without lint warnings
**Priority:** P3 | **Tags:** testing, refactor | **Epic:** 3.2
**Updated:** 2026-12-28 14:59

Phase G of TASK-103, after the refactoring (TASK-113). TASK-096 is merged in here as part 2. One PR.

### Part 1: the smoke test under Vitest
`scripts/smoke-test-mcp-server.js` is plain CJS with its own `expect()`, its own `log()` and its own `McpClient` that speaks JSON-RPC over stdout. Raised in review of PR #11.

- **A separate Vitest project:** `vitest.config.smoke.ts`, run from `npm run smoke:mcp-server` and excluded from `npm test`. It packs the package, installs it into an empty temp directory and starts processes, and it needs `npm run build` first, so it must not slow the unit tests down.
- **TypeScript, with real `expect()` diffs and named cases** instead of `log()` lines.
- **The SDK's client:** `Client` and `StdioClientTransport` from `@modelcontextprotocol/sdk`, already in `devDependencies`, replace `McpClient`.

What must not be lost:
- **The `bin` check:** `npm publish` silently drops a `bin` path starting with `./` while `npm pack` keeps it, so the tarball under test passes while the published package ships with no `bin`. This was a real incident.
- **`childEnv()`:** strips `TASKPLANNER_WORKSPACE_ROOT`, `CURSOR_WORKSPACE_ROOT`, `VSCODE_WORKSPACE_ROOT`, `PWD` and `INIT_CWD`, so a passing run proves the variable under test is what located `.tasks/`.
- **The packed and installed tarball** is what runs, not the working tree.
- **The parallel creates** from several servers on one board (TASK-107).

### Part 2: a typed Claude kit test (was TASK-096)
`views/claude/mod/test/pane.test.ts` has the only two lint warnings in the repo (`@typescript-eslint/no-explicit-any` on the mod kit's `on` and `$`). The kit's types live in a gitignored folder, so the file is not typechecked either. Give the kit a small local type for what the test uses (mount, press, the engine handle) and drop the `any`s.

**Done when** `npm run smoke:mcp-server` runs under Vitest with every check of the old script, the script is deleted, `npm run lint` reports 0 warnings, and `npm run validate:claude-plugin` passes.

---
