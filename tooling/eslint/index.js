import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import jsxA11y from 'eslint-plugin-jsx-a11y'

/**
 * The shared flat config: TypeScript, React hooks and accessibility.
 *
 *   import { config } from '@aurimasniekis/ts-x-ui/eslint'
 *   export default config({ ignores: ['src/routeTree.gen.ts'] })
 */
export function config({ ignores = [], nodeFiles = ['*.config.{js,ts}', 'scripts/**', 'e2e/**'], extra = [] } = {}) {
  return tseslint.config(
    { ignores: ['node_modules', 'dist', 'playwright-report', 'test-results', ...ignores] },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    jsxA11y.flatConfigs.recommended,
    {
      files: ['**/*.{ts,tsx}'],
      languageOptions: { globals: globals.browser },
      plugins: { 'react-hooks': reactHooks },
      rules: {
        'react-hooks/rules-of-hooks': 'error',
        'react-hooks/exhaustive-deps': 'warn',
        '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
        // Fields that take focus when a dialog or step opens do so on purpose.
        'jsx-a11y/no-autofocus': 'off',
        'jsx-a11y/label-has-associated-control': ['error', { depth: 4 }],
      },
    },
    { files: nodeFiles, languageOptions: { globals: globals.node } },
    // Playwright fixtures use `use()` and empty patterns by design.
    { files: ['e2e/**/*.ts'], rules: { 'react-hooks/rules-of-hooks': 'off', 'no-empty-pattern': 'off' } },
    ...extra,
  )
}

export default config
