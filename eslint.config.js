import { config } from './tooling/eslint/index.js'

export default config({ ignores: ['playground/dist', '.consumer'], nodeFiles: ['*.config.{js,ts}', 'scripts/**', 'e2e/**', 'playground/vite.config.ts'] })
