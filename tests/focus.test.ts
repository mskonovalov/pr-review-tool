import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrange, defaultFocus, intentDecision, openedByIntent } from '../src/core/focus.ts'
import type { LabelledFile } from '../src/contract/plan.ts'
import { catalogue } from '../src/core/labels.ts'
import type { Group, Priority } from '../src/contract/vocabulary.ts'

const file = (path: string, group: Group, priority: Priority, lines = 1, label?: string): LabelledFile => ({
  path,
  group,
  priority,
  description: catalogue.find((entry) => entry.label === label),
  additions: lines,
  deletions: 0,
})

const files = [
  file('README.md', 'docs', 'skim'),
  file('src/a.spec.ts', 'unit tests', 'skim'),
  file('src/moved.ts', 'production', 'skim', 1, 'moved code'),
  file('main.tf', 'infra', 'review'),
  file('e2e/a.ts', 'e2e/integration tests', 'skim'),
  file('src/a.ts', 'production', 'review'),
  file('package-lock.json', 'generated', 'skim'),
  file('infrastructure/a.test.ts', 'infra tests', 'skim'),
]

const order = (focus: Parameters<typeof arrange>[1]) =>
  arrange(files, focus).flatMap((section) => section.entries.map(({ file: entry, fold }) => `${entry.path}${fold ? ' (folded)' : ''}`))

test('feature/fix puts review files first and folds every skim file', () => {
  assert.deepEqual(order('feature/fix'), [
    'src/a.ts',
    'main.tf',
    'src/moved.ts (folded)',
    'e2e/a.ts (folded)',
    'src/a.spec.ts (folded)',
    'infrastructure/a.test.ts (folded)',
    'README.md (folded)',
    'package-lock.json (folded)',
  ])
})

test('refactor promotes refactoring descriptions next to the review files, expanded', () => {
  assert.deepEqual(order('refactor').slice(0, 3), ['src/a.ts', 'main.tf', 'src/moved.ts'])
})

test('docs puts docs first, expanded', () => {
  assert.deepEqual(order('docs').slice(0, 2), ['README.md', 'src/a.ts'])
})

test('tests puts e2e, unit and infra tests first, expanded', () => {
  assert.deepEqual(order('tests').slice(0, 4), ['e2e/a.ts', 'src/a.spec.ts', 'infrastructure/a.test.ts', 'src/a.ts'])
})

test('no focus folds a production or infra review file', () => {
  const focuses = ['feature/fix', 'refactor', 'docs', 'tests'] as const
  const reviewFolded = focuses.flatMap((focus) =>
    arrange(files, focus).flatMap((section) =>
      section.entries.filter(({ file: entry, fold }) => fold && entry.priority === 'review'),
    ),
  )
  assert.deepEqual(reviewFolded, [])
})

test('default focus is feature/fix when a production or infra file needs review', () => {
  assert.equal(defaultFocus(files), 'feature/fix')
})

test('otherwise the default focus follows the group with the most changed lines', () => {
  assert.equal(defaultFocus([file('README.md', 'docs', 'skim', 10), file('src/a.spec.ts', 'unit tests', 'skim', 3)]), 'docs')
  assert.equal(defaultFocus([file('README.md', 'docs', 'skim', 3), file('e2e/a.ts', 'e2e/integration tests', 'skim', 10)]), 'tests')
  assert.equal(defaultFocus([file('src/a.ts', 'production', 'skim', 10), file('README.md', 'docs', 'skim', 3)]), 'refactor')
  assert.equal(defaultFocus([file('yarn.lock', 'generated', 'skim', 10)]), 'feature/fix')
})

test('the default focus considers only groups that have files', () => {
  assert.equal(defaultFocus([file('docs/a.png', 'docs', 'skim', 0)]), 'docs')
})

const bump = [file('package.json', 'tooling', 'skim'), file('yarn.lock', 'generated', 'skim')]
const feature = [file('src/upload.ts', 'production', 'review'), file('src/upload.spec.ts', 'unit tests', 'skim'), ...bump]

test('code that surely carries the intent keeps tests, dependencies and generated files folded', () => {
  const scores = new Map([['src/upload.ts', 0.96], ['src/upload.spec.ts', 0.7], ['package.json', 0.56], ['yarn.lock', 0.05]])
  assert.deepEqual(openedByIntent(feature, scores), [])
})

test('without such code, every file that carries the intent is opened', () => {
  assert.deepEqual(openedByIntent(bump, new Map([['package.json', 0.95], ['yarn.lock', 0.05]])), ['package.json'])
  const unsure = new Map([['src/upload.ts', 0.79], ['src/upload.spec.ts', 0.91], ['package.json', 0.3]])
  assert.deepEqual(openedByIntent(feature, unsure), ['src/upload.ts', 'src/upload.spec.ts'])
})

test('code whose changes are all skimmed is not left to read, so it does not keep the others folded', () => {
  const skimmed = [file('src/schemas.ts', 'production', 'skim'), ...bump]
  const scores = new Map([['src/schemas.ts', 0.85], ['package.json', 0.87], ['yarn.lock', 0.07]])
  assert.deepEqual(openedByIntent(skimmed, scores), ['src/schemas.ts', 'package.json'])
})

test('a file that needs review anyway leaves the files that do not carry the intent folded', () => {
  assert.deepEqual(openedByIntent(feature, new Map([['src/upload.ts', 0.2], ['package.json', 0.3]])), [])
})

test('when every file would be folded, the one with the highest score is opened, or the first without scores', () => {
  assert.deepEqual(openedByIntent(bump, new Map([['package.json', 0.2], ['yarn.lock', 0.4]])), ['yarn.lock'])
  assert.deepEqual(openedByIntent(bump, new Map()), ['package.json'])
  assert.deepEqual(openedByIntent([], new Map()), [])
})

test('the decision names the code that carries the intent, or the files opened and why', () => {
  const carried = new Map([['src/upload.ts', 0.96], ['package.json', 0.56]])
  assert.equal(intentDecision(feature, carried, []), 'Core: src/upload.ts 0.96. Other files fold by group.')
  const bumped = new Map([['package.json', 0.95], ['yarn.lock', 0.05]])
  assert.equal(intentDecision(bump, bumped, ['package.json']), 'No core code. Opened for the intent: package.json 0.95.')
  const low = new Map([['package.json', 0.2], ['yarn.lock', 0.4]])
  assert.equal(intentDecision(bump, low, ['yarn.lock']), 'Every file would be folded. Opened: yarn.lock 0.40.')
  assert.equal(intentDecision(bump, new Map(), ['package.json']), 'Every file would be folded. Opened: package.json.')
  assert.equal(intentDecision(feature, new Map([['src/upload.ts', 0.2]]), []), '')
})

test('the decision names three files and counts the rest', () => {
  const manifests = ['a', 'b', 'c', 'd', 'e'].map((name) => file(`${name}/package.json`, 'tooling', 'skim'))
  const scores = new Map(manifests.map(({ path }) => [path, 0.9]))
  assert.equal(
    intentDecision(manifests, scores, manifests.map(({ path }) => path)),
    'No core code. Opened for the intent: a/package.json 0.90, b/package.json 0.90, c/package.json 0.90 and 2 more.',
  )
})
