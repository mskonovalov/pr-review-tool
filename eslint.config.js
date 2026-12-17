import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'

export default defineConfig(
  { ignores: ['dist/', 'node_modules/', 'probe/', 'sem-diff/out/'] },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'VariableDeclaration[kind="let"]', message: 'Use const.' },
        { selector: 'VariableDeclaration[kind="var"]', message: 'Use const.' },
      ],
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', package: 'node:test', name: ['test'] }] },
      ],
    },
  },
  // The parts know the contract and nothing of each other; docs/architecture.md says why.
  ...[
    { files: 'src/contract/**', others: 'core|github|extension|sem-diff', globals: ['document', 'window', 'location', 'chrome', 'fetch'] },
    { files: 'src/core/**', others: 'github|extension|sem-diff', globals: ['document', 'window', 'location', 'chrome', 'fetch'] },
    { files: 'src/github/page/**', others: 'core|input|view|extension', globals: ['chrome'] },
    { files: 'src/github/input/**', others: 'core|view|extension', globals: ['chrome'] },
    { files: 'src/github/view/**', others: 'core|input|extension', globals: ['chrome'] },
    // The core's contract tests run the core alone: no GitHub page, no browser, no network.
    {
      files: ['tests/contract/**', 'tests/support/**', 'tests/cases.test.ts', 'tests/review.test.ts'],
      others: 'github|extension|sem-diff',
      globals: ['document', 'window', 'location', 'chrome', 'fetch'],
    },
  ].map(({ files, others, globals }) => ({
    files: Array.isArray(files) ? files : [files],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ regex: `/(${others})/`, message: `${[files].flat().join(', ')} imports nothing from ${others.replaceAll('|', ', ')}.` }] },
      ],
      'no-restricted-globals': ['error', ...globals],
    },
  })),
  { files: ['**/*.js'], extends: [tseslint.configs.disableTypeChecked] },
)
