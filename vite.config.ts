import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative URLs work at any GitHub Pages path, including after a repo rename.
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 800 },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
})
