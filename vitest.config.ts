import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  test: {
    pool: 'threads',
    // One worker per test file spikes CPU/heat on a laptop. Cap concurrency;
    // override with VITEST_MAX_WORKERS or --maxWorkers on an idle machine/CI.
    maxWorkers: 5,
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
