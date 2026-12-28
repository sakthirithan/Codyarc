import js from '@eslint/js'
import ts from 'typescript-eslint'
export default [
  { ignores: ['**/dist/**', 'apps/api/generated/**', 'coverage', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...ts.configs.recommended,
]
