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
  // Each folder of src may import only what stands below it, so that the logic can be run and tested with no browser, no GitHub and no model.
  {
    files: ['src/logic/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ regex: '/(llm|github|extension|sem-diff)/', message: 'src/logic imports only from src/logic.' }] },
      ],
      'no-restricted-globals': ['error', 'document', 'window', 'location', 'chrome', 'fetch'],
    },
  },
  {
    files: ['src/llm/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ regex: '/(github|extension|sem-diff)/', message: 'src/llm imports only from src/llm and src/logic.' }] },
      ],
      'no-restricted-globals': ['error', 'document', 'window', 'location', 'chrome', 'fetch'],
    },
  },
  {
    files: ['src/github/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ regex: '/(llm|extension)/', message: 'src/github imports only from src/github and src/logic.' }] },
      ],
      'no-restricted-globals': ['error', 'chrome'],
    },
  },
  {
    files: ['src/github/input/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { regex: '/(llm|extension|view)/', message: 'What reads GitHub imports nothing of what draws on it.' },
          ],
        },
      ],
    },
  },
  { files: ['**/*.js'], extends: [tseslint.configs.disableTypeChecked] },
)
