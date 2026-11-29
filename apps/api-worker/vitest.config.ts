import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    pool: 'threads',
    fileParallelism: true,
    isolate: false,
    include: ['tests/**/*.test.ts'],
  },
});
