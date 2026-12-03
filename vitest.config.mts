import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/unit/**/*.test.ts', 'test/golden/**/*.test.ts'],
    // Avoid oversubscribing the Windows host when golden tests start WASM runtimes.
    ...(process.platform === 'win32' ? { maxWorkers: 2, testTimeout: 30_000 } : {}),
  },
});
