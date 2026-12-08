import { defineConfig } from 'vitest/config';

// Each workspace is its own project so it can use its own environment
// (node for shared/server, jsdom for web). Web has its own vitest.config.ts.
export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/*'],
  },
});
