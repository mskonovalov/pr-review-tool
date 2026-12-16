import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  catalogue,
  defaultPathRules,
  groupFor,
  matchesGlob,
  resolvePriority,
  ruleGroups,
  type RuleGroup,
} from '../src/core/labels.ts'
import { colorRules } from '../src/github/view/colors.ts'

const group = (path: string) => groupFor(path, defaultPathRules, ruleGroups)

test('globs match at any depth on segment boundaries', () => {
  assert.equal(matchesGlob('main.tf', '*.tf'), true)
  assert.equal(matchesGlob('deploy/aws/main.tf', '*.tf'), true)
  assert.equal(matchesGlob('docs/guide.txt', 'docs/**'), true)
  assert.equal(matchesGlob('packages/app/docs/guide.txt', 'docs/**'), true)
  assert.equal(matchesGlob('mydocs/guide.txt', 'docs/**'), false)
  assert.equal(matchesGlob('a/infrastructure/b/c.yaml', '**/infrastructure/**'), true)
  assert.equal(matchesGlob('src/a.test.ts', '*.test.*'), true)
  assert.equal(matchesGlob('src/atest.ts', '*.test.*'), false)
})

test('assigns each default group from its path rules', () => {
  assert.equal(group('infrastructure/main.tf'), 'infra')
  assert.equal(group('Dockerfile.prod'), 'infra')
  assert.equal(group('.github/workflows/ci.yml'), 'infra')
  assert.equal(group('charts/api/helm/values.yaml'), 'infra')
  assert.equal(group('infrastructure/__tests__/stack.test.ts'), 'infra tests')
  assert.equal(group('.buildkite/pipeline.spec.ts'), 'infra tests')
  assert.equal(group('playground/e2e/login.ts'), 'e2e/integration tests')
  assert.equal(group('src/api.integration.ts'), 'e2e/integration tests')
  assert.equal(group('src/api.e2e-spec.ts'), 'e2e/integration tests')
  assert.equal(group('src/api.spec.ts'), 'unit tests')
  assert.equal(group('src/__mocks__/fs.ts'), 'unit tests')
  assert.equal(group('README.md'), 'docs')
  assert.equal(group('docs/guide/index.html'), 'docs')
  assert.equal(group('services/api/package.json'), 'tooling')
  assert.equal(group('packages/a/tsconfig.build.json'), 'tooling')
  assert.deepEqual(
    ['.prettierrc', 'eslint.config.mjs', 'apps/web/vite.config.ts', 'pyproject.toml', 'go.mod', 'Makefile', '.gitignore']
      .map(group)
      .filter((found) => found !== 'tooling'),
    [],
  )
  assert.equal(group('src/config/database.config.ts'), 'production')
  assert.equal(group('config/app.yaml'), 'production')
  assert.equal(group('.eslintrc.yml'), 'tooling')
  assert.equal(group('.pre-commit-config.yaml'), 'tooling')
  assert.equal(group('package-lock.json'), 'generated')
  assert.equal(group('packages/a/pnpm-lock.yaml'), 'generated')
  assert.equal(group('api/service.pb.go'), 'generated')
  assert.equal(group('src/server.ts'), 'production')
})

test('first matching rule wins', () => {
  assert.equal(group('e2e/README.md'), 'e2e/integration tests')
  assert.equal(group('src/__tests__/__snapshots__/a.test.ts.snap'), 'generated')
  assert.equal(group('infrastructure/package.json'), 'tooling')
  assert.equal(group('infrastructure/yarn.lock'), 'generated')
  assert.equal(group('infrastructure/lib/ecs.ts'), 'infra')
  assert.equal(group('e2e/playwright.config.ts'), 'tooling')
})

test('groups are tried in the order given', () => {
  const infraFirst: RuleGroup[] = ['infra', 'generated', 'tooling', 'e2e/integration tests', 'unit tests', 'docs']
  assert.equal(groupFor('infrastructure/package.json', defaultPathRules, infraFirst), 'infra')
  assert.equal(groupFor('services/api/package.json', defaultPathRules, infraFirst), 'tooling')
})

test('a group takes its chosen colour, and the theme colour when none was chosen', () => {
  const rules = colorRules({ production: '#112233' })
  assert.match(rules, /--prr-group-2: #112233;/)
  assert.match(rules, /--prr-group-0: var\(--fgColor-done, #8250df\);/)
})

test('priority prefers the stored choice, then the description, then the group', () => {
  const comments = catalogue.find((entry) => entry.label === 'comments only')
  const behaviour = catalogue.find((entry) => entry.label === 'behaviour change')
  assert.equal(resolvePriority('production', undefined, undefined, false), 'review')
  assert.equal(resolvePriority('infra', undefined, undefined, false), 'review')
  assert.equal(resolvePriority('unit tests', undefined, undefined, false), 'skim')
  assert.equal(resolvePriority('production', comments, undefined, false), 'skim')
  assert.equal(resolvePriority('docs', behaviour, undefined, false), 'review')
  assert.equal(resolvePriority('production', comments, 'review', false), 'review')
  assert.equal(resolvePriority('production', undefined, 'skim', false), 'skim')
  assert.equal(resolvePriority('docs', undefined, undefined, false), 'skim')
  assert.equal(resolvePriority('docs', undefined, undefined, true), 'review')
  assert.equal(resolvePriority('unit tests', undefined, undefined, true), 'skim')
  assert.equal(resolvePriority('docs', undefined, 'skim', true), 'skim')
})
