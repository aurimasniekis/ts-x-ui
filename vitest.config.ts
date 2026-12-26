import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: [{ find: /^@aurimasniekis\/ts-x-ui$/, replacement: `${import.meta.dirname}/src/index.ts` }, { find: /^@aurimasniekis\/ts-x-ui\/([a-z-]+)$/, replacement: `${import.meta.dirname}/src/$1/index` }] },
  test: { environment: 'jsdom', globals: true, setupFiles: ['test/setup.ts'], include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'], css: false, testTimeout: 15_000 },
})
