import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['mcp/test/smoke/*.smoke.ts'],
    globalSetup: ['mcp/test/smoke/installPackage.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
