import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  test: {
    pool: 'threads',
    // The suite is broad but cheap; spawning one worker per test file spikes
    // CPU/heat on a laptop. Keep the dev box calm by default and allow
    // VITEST_MAX_WORKERS to raise it on an idle machine or CI.
    maxWorkers: Number(process.env.VITEST_MAX_WORKERS ?? 5),
  },
  resolve: {
    alias: {
      '@': root,
      '~': root,
      '@@': root,
      '~~': root,
    },
  },
});
