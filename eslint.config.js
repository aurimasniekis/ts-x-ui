import { config } from './tooling/eslint/index.js'

export default config({ ignores: ['playground/dist', 'playground/src/routeTree.gen.ts', 'test/consumer'], nodeFiles: ['*.config.{js,ts}', 'scripts/**', 'e2e/**', 'playground/vite.config.ts'] })
