# mcp/ — MCP server and the npm package `@smekai/taskplanner`

- Source: `src/server.ts` (stdio MCP server) registers one module per tool from `src/tools/`. `src/answers.ts` and `src/inputs.ts` hold what the tools share, `src/workspaceBoard.ts` opens the board for a call. It imports only `src/core/`, enforced by lint.
- `npm run build` writes `dist/mcp-server.js`, `dist/index.js` (the core library) and `ui/board/index.html`. All three are gitignored here. The same server and board are copied into each plugin in `views/{claude,cursor,codex}/`.
- The version string in `src/server.ts` is set by `scripts/bump-version.js`; do not edit it by hand.
- Tests: `test/` (Vitest). `test/smoke/*.smoke.ts` is a separate project (`vitest.config.smoke.mts`, `npm run smoke:mcp-server`, also in CI): it packs this folder, installs the tarball once and drives the server over stdio, so it needs `npm run build` first. One server per file, one temporary board per test.
- Every tool takes `workspace_root`, and only that folder and its parents are searched then; the other places in `src/boardLocation.ts` count only without it. Hosts start the server from their plugin cache, not from the repository.
