# views/vscode/ — the VS Code and Cursor extension

- Source: `src/extension.ts` and below. It may import only `src/core/` and itself, enforced by lint. The manifest is the root `package.json` (`main: ./dist/extension.js`), because the VSIX is packaged from the repository root.
- Webviews have two halves:
  - `src/views/webview/` runs in the extension: panels, and the HTML of each page. `messages.ts` types every message between the halves; each panel has one handler per message.
  - `src/pages/` runs in the browser: one `.ts` per page with the CSS it imports, and its own `tsconfig.json` (DOM). `import page from 'page:kanban'` gives the bundled script and styles as text (`scripts/webview-pages.js`), so the page is inlined and the extension stays one file. Data for a page goes through `data` of `getWebviewHtml` as JSON, never into the script. Logic worth a test goes into a file without the DOM (`dropPosition.ts`, `collapsedColumns.ts`, `taskForm.ts`).
- Commands take a `Project` (`src/project/project.ts`), which holds the store, the config and the folders.
- In Cursor, `extension.ts` registers the bundled `views/cursor/` plugin, which is why the VSIX ships that folder (`files` in the root `package.json`, which lists everything the VSIX holds).
- Tests: `test/` (Vitest, run by `npm test`).
- Build: `npm run build` → `dist/extension.js`. Package: `npm run package`.
