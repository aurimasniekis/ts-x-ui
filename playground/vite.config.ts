import path from 'node:path'
import { defineConfig, mergeConfig } from 'vite'
import { createSPAConfig } from '../src/vite/index.js'
import { exampleCodePlugin } from './example-code'

const src = path.resolve(import.meta.dirname, '../src')

// The playground uses the library's sources, so a change shows at once. That
// the built package works is what `pnpm verify:consumer` checks.
export default defineConfig(async () =>
  mergeConfig(await createSPAConfig({ router: { quoteStyle: 'single' } }), {
    plugins: [exampleCodePlugin()],
    resolve: {
      alias: [
        { find: /^@aurimasniekis\/ts-x-ui$/, replacement: `${src}/index.ts` },
        { find: /^@aurimasniekis\/ts-x-ui\/([\w-]+)$/, replacement: `${src}/$1` },
      ],
    },
    server: { port: 5180, proxy: {} },
  }),
)
