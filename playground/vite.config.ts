import path from 'node:path'
import { defineConfig, mergeConfig, type Plugin } from 'vite'
import { createSPAConfig } from '../src/vite/index.js'
import { exampleCodePlugin } from './example-code'

/** GitHub Pages answers unknown addresses with 404.html. As a copy of the page, it lets the router open links into the playground. */
const notFoundPage = (): Plugin => ({
  name: 'playground:not-found-page',
  apply: 'build',
  generateBundle: {
    order: 'post',
    handler(_, bundle) {
      const page = bundle['index.html']
      if (page?.type !== 'asset') this.error('there is no index.html to copy')
      this.emitFile({ type: 'asset', fileName: '404.html', source: page.source })
    },
  },
})

const src = path.resolve(import.meta.dirname, '../src')

// The playground uses the library's sources, so a change shows at once. That
// the built package works is what `pnpm verify:consumer` checks.
export default defineConfig(async () =>
  mergeConfig(await createSPAConfig({ router: { quoteStyle: 'single' } }), {
    plugins: [exampleCodePlugin(), notFoundPage()],
    resolve: {
      alias: [
        { find: /^@aurimasniekis\/ts-x-ui$/, replacement: `${src}/index.ts` },
        { find: /^@aurimasniekis\/ts-x-ui\/([\w-]+)$/, replacement: `${src}/$1` },
      ],
    },
    // GitHub Pages serves a project below /<repository>/; its workflow says where.
    base: `${process.env.PLAYGROUND_BASE ?? ''}/`,
    server: { port: 5180, proxy: {} },
  }),
)
