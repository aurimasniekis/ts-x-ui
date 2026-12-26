import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin, PluginOption, UserConfig } from 'vite'
import { THEME_STORAGE_KEY, themeInitScript } from '../theme/provider.js'
import type { ModePreference } from '../theme/context.js'

/**
 * Sonner adds its stylesheet with a <style> element when its module loads,
 * which a strict Content-Security-Policy refuses. tailwind.css and styles.css
 * include the same CSS, so the call is taken out of builds.
 */
export function sonnerWithoutInlineStyle(): Plugin {
  return {
    name: 'ts-x-ui:sonner-without-inline-style',
    apply: 'build',
    transform(code, id) {
      if (!/\/sonner\/dist\/index\.m?js$/.test(id)) return
      const out = code.replace(/^__insertCSS\(/m, 'void (')
      if (out === code) this.error('sonner no longer calls __insertCSS; check how it adds its styles')
      return { code: out, map: null }
    },
  }
}

/** themeInit adds a small script file to the page's head that sets the saved mode before the first paint. */
export function themeInit({ storageKey = THEME_STORAGE_KEY, defaultMode = 'dark' as ModePreference } = {}): Plugin {
  const source = themeInitScript({ storageKey, defaultMode })
  const name = 'theme-init.js'
  let base = '/'
  return {
    name: 'ts-x-ui:theme-init',
    configResolved(c) {
      base = c.base
    },
    configureServer(server) {
      server.middlewares.use(`${base}${name}`, (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript')
        res.end(source)
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: name, source })
    },
    transformIndexHtml: { order: 'post', handler: () => [{ tag: 'script', attrs: { src: `${base}${name}` }, injectTo: 'head-prepend' }] },
  }
}

/** keepDirectory leaves an empty .gitkeep in the output, so that go:embed finds the folder in a fresh checkout. */
export function keepDirectory(file = '.gitkeep'): Plugin {
  let out = ''
  return {
    name: 'ts-x-ui:keep-directory',
    apply: 'build',
    configResolved(c) {
      out = path.resolve(c.root, c.build.outDir)
    },
    closeBundle() {
      mkdirSync(out, { recursive: true })
      writeFileSync(path.join(out, file), '')
    },
  }
}

export interface SPAOptions {
  /** Where the server listens during development (default http://127.0.0.1:8080). */
  api?: string
  /** Paths the development server passes on (default /api). */
  proxy?: string[]
  /** The build goes here; for a Go server the folder it embeds. */
  outDir?: string
  /** Mode before anyone chose one. */
  defaultMode?: ModePreference
  /** Options of TanStack's router plugin; false leaves it out. */
  router?: Record<string, unknown> | false
  /** Options of vite-plugin-pwa; without them there is no service worker. */
  pwa?: Record<string, unknown>
  /** Tailwind (default true). An application that imports styles.css does not need it. */
  tailwind?: boolean
  plugins?: PluginOption[]
}

/**
 * createSPAConfig is the Vite configuration of a single-page application that
 * a server with a strict Content-Security-Policy embeds. It is an ordinary
 * config object: change it with mergeConfig.
 *
 *   export default defineConfig(createSPAConfig({ outDir: '../internal/webui/dist' }))
 */
export async function createSPAConfig(o: SPAOptions = {}): Promise<UserConfig> {
  const plugins: PluginOption[] = []
  // Loaded here, so that an application only installs the plugins it uses.
  if (o.router !== false) {
    const { tanstackRouter } = await import('@tanstack/router-plugin/vite')
    plugins.push(tanstackRouter({ target: 'react', autoCodeSplitting: true, routesDirectory: './src/routes', generatedRouteTree: './src/routeTree.gen.ts', ...o.router }))
  }
  plugins.push((await import('@vitejs/plugin-react')).default())
  if (o.tailwind !== false) plugins.push((await import('@tailwindcss/vite')).default())
  plugins.push(sonnerWithoutInlineStyle(), themeInit({ defaultMode: o.defaultMode }))
  if (o.pwa) plugins.push((await import('vite-plugin-pwa')).VitePWA(o.pwa))
  if (o.outDir) plugins.push(keepDirectory())
  plugins.push(...(o.plugins ?? []))
  const target = o.api ?? 'http://127.0.0.1:8080'
  return {
    plugins,
    resolve: { alias: { '@': path.resolve('src') }, dedupe: ['react', 'react-dom', '@tanstack/react-query', '@tanstack/react-router', '@tanstack/react-form', '@tanstack/react-table'] },
    build: {
      ...(o.outDir ? { outDir: o.outDir, emptyOutDir: true } : {}),
      sourcemap: false,
      chunkSizeWarningLimit: 800,
      // Never data: URIs; a policy that allows fonts and images from 'self' refuses them.
      assetsInlineLimit: 0,
    },
    server: { port: 5173, proxy: Object.fromEntries((o.proxy ?? ['/api']).map((p) => [p, { target, changeOrigin: false }])) },
  }
}
