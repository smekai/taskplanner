import { createRequire } from 'node:module';
import { defineConfig } from 'vitest/config';

// Not an import: Vite would bundle the CommonJS file into this config and break its own requires.
const { webviewPagesVitePlugin } = createRequire(import.meta.url)('./scripts/webview-pages.js');

export default defineConfig({
  plugins: [webviewPagesVitePlugin()],
  test: {
    include: [
      'test/**/*.test.ts',
      'mcp/test/**/*.test.ts',
      'views/vscode/test/**/*.test.ts',
      'views/claude/mod/test/**/*.spec.ts',
      'views/mcp-app/test/**/*.test.ts',
    ],
    globals: true,
  },
});
