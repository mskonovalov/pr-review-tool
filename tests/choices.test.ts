import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  defaultSettings,
  parseCatalogue,
  parseChoices,
  parsePullRequestChoices,
  parseSettings,
} from '../src/core/choices.ts'
import { pullRequestKey, pullRequestOf } from '../src/github/page/selectors.ts'
import { labelsFor } from '../src/core/labels.ts'

test('keys choices by repository and pull request', () => {
  assert.equal(pullRequestKey('/vitejs/vite/pull/24206/changes'), '/vitejs/vite/pull/24206')
  assert.equal(pullRequestKey('/vitejs/vite/pull/24206/changes/abc..def'), '/vitejs/vite/pull/24206')
  assert.equal(pullRequestKey('/vitejs/vite/pull/24206'), undefined)
})

test('finds the pull request of any of its pages', () => {
  assert.equal(pullRequestOf('/vitejs/vite/pull/24206'), '/vitejs/vite/pull/24206')
  assert.equal(pullRequestOf('/vitejs/vite/pull/24206/commits'), '/vitejs/vite/pull/24206')
  assert.equal(pullRequestOf('/vitejs/vite/pull/24206/changes/abc..def'), '/vitejs/vite/pull/24206')
  assert.equal(pullRequestOf('/vitejs/vite/pull/242067'), '/vitejs/vite/pull/242067')
  assert.equal(pullRequestOf('/vitejs/vite/pulls'), undefined)
  assert.equal(pullRequestOf('/vitejs/vite/issues/24206'), undefined)
})

test('accepts well-formed choices and rejects anything else', () => {
  const choices = { '/o/r/pull/1': { 'src/a.ts': { group: 'docs', description: 'wiring', priority: 'skim' } } }
  assert.deepEqual(parseChoices(choices), choices)
  assert.deepEqual(parseChoices({ '/o/r/pull/1': { 'src/a.ts': {} } }), { '/o/r/pull/1': { 'src/a.ts': {} } })
  assert.equal(parseChoices({ '/o/r/pull/1': { 'src/a.ts': { group: 'nonsense' } } }), undefined)
  assert.equal(parseChoices({ '/o/r/pull/1': { 'src/a.ts': { priority: 'maybe' } } }), undefined)
  assert.equal(parseChoices({ '/o/r/pull/1': [] }), undefined)
  assert.equal(parseChoices('text'), undefined)
})

test('accepts the default settings and rejects malformed ones', () => {
  assert.deepEqual(parseSettings(defaultSettings), defaultSettings)
  assert.equal(
    parseSettings({
      ...defaultSettings,
      catalogue: [
        { label: 'x', priority: 'skim' },
        { label: 'x', priority: 'review' },
      ],
    }),
    undefined,
  )
  assert.equal(parseSettings({ ...defaultSettings, catalogue: [{ label: 'x', priority: 'later' }] }), undefined)
  assert.equal(parseSettings({ ...defaultSettings, pathRules: { infra: ['*.tf'] } }), undefined)
})

test('settings stored without a rule order or colours get the defaults', () => {
  const { pathRules, catalogue } = defaultSettings
  assert.deepEqual(parseSettings({ pathRules, catalogue }), defaultSettings)
})

test('accepts a stored rule order and colours, and rejects malformed ones', () => {
  const ruleOrder = ['infra', 'generated', 'tooling', 'docs', 'unit tests', 'e2e/integration tests']
  const colors = { infra: '#112233', 'unit tests': '#abcdef' }
  assert.deepEqual(parseSettings({ ...defaultSettings, ruleOrder, colors }), { ...defaultSettings, ruleOrder, colors })
  assert.equal(parseSettings({ ...defaultSettings, ruleOrder: ['infra', 'docs'] }), undefined)
  assert.equal(parseSettings({ ...defaultSettings, ruleOrder: ruleOrder.map(() => 'infra') }), undefined)
  assert.equal(parseSettings({ ...defaultSettings, colors: { infra: 'red; } body { display: none' } }), undefined)
  assert.equal(parseSettings({ ...defaultSettings, colors: { nonsense: '#112233' } }), undefined)
})

test('parses the description list text', () => {
  assert.deepEqual(parseCatalogue('behaviour change | review\n\n wiring|skim '), [
    { label: 'behaviour change', priority: 'review' },
    { label: 'wiring', priority: 'skim' },
  ])
  assert.equal(parseCatalogue('wiring'), undefined)
  assert.equal(parseCatalogue('skim'), undefined)
  assert.equal(parseCatalogue(' | skim'), undefined)
  assert.equal(parseCatalogue('wiring | skim\nwiring | review'), undefined)
})

test('a stored pull request keeps its valid choices when one entry is malformed', () => {
  assert.deepEqual(parsePullRequestChoices({ 'a.ts': { priority: 'later' }, 'b.ts': { group: 'docs' } }), {
    'b.ts': { group: 'docs' },
  })
  assert.deepEqual(parsePullRequestChoices('text'), {})
})

test('stored choices override path rules, and a description sets the default priority', () => {
  const files = ['src/a.ts', 'src/b.ts', 'src/c.ts', 'README.md'].map((path) => ({ path, status: 'modified' as const }))
  const labels = labelsFor(files, {
    ...defaultSettings,
    choices: {
      'src/a.ts': { group: 'docs' },
      'src/b.ts': { description: 'comments only' },
      'src/c.ts': { description: 'comments only', priority: 'review' },
      'README.md': { description: '' },
    },
  }, '')
  assert.deepEqual(
    labels.map(({ path, group, description, priority }) => [path, group, description?.label, priority]),
    [
      ['src/a.ts', 'docs', undefined, 'skim'],
      ['src/b.ts', 'production', 'comments only', 'skim'],
      ['src/c.ts', 'production', 'comments only', 'review'],
      ['README.md', 'docs', undefined, 'skim'],
    ],
  )
})

test('labels use the stored path rules and catalogue, not the defaults', () => {
  const files = ['src/a.ts', 'src/b.ts'].map((path) => ({ path, status: 'modified' as const }))
  const labels = labelsFor(files, {
    pathRules: { ...defaultSettings.pathRules, docs: ['src/a.ts'] },
    ruleOrder: defaultSettings.ruleOrder,
    catalogue: [{ label: 'logging', priority: 'skim' }],
    choices: { 'src/b.ts': { description: 'logging' } },
  }, '')
  assert.deepEqual(
    labels.map(({ group, description, priority }) => [group, description?.label, priority]),
    [
      ['docs', undefined, 'skim'],
      ['production', 'logging', 'skim'],
    ],
  )
})

test('a renamed file is described as renamed and skimmed, unless the reviewer chose otherwise', () => {
  const files = ['src/a.ts', 'src/b.ts'].map((path) => ({ path, status: 'renamed' as const }))
  const labels = labelsFor(files, { ...defaultSettings, choices: { 'src/b.ts': { priority: 'review' } } }, '')
  assert.deepEqual(
    labels.map(({ description, priority }) => [description?.label, priority]),
    [
      ['file renamed', 'skim'],
      ['file renamed', 'review'],
    ],
  )
})

test('a deleted file is described as deleted and skimmed, unless the reviewer chose otherwise', () => {
  const files = ['src/a.ts', 'src/b.ts', 'src/c.ts'].map((path) => ({ path, status: 'removed' as const }))
  const labels = labelsFor(files, {
    ...defaultSettings,
    choices: { 'src/b.ts': { description: 'behaviour change' }, 'src/c.ts': { priority: 'review' } },
  }, '')
  assert.deepEqual(
    labels.map(({ description, priority }) => [description?.label, priority]),
    [
      ['file deleted', 'skim'],
      ['behaviour change', 'review'],
      ['file deleted', 'review'],
    ],
  )
})

test('docs files are reviewed when the title mentions docs or every changed file is docs', () => {
  const priorities = (paths: string[], title: string) => {
    const files = paths.map((path): { path: string; status: 'modified' } => ({ path, status: 'modified' }))
    return labelsFor(files, { ...defaultSettings, choices: {} }, title).map(({ priority }) => priority)
  }
  assert.deepEqual(priorities(['README.md', 'docs/guide.md'], 'Ask for a decision'), ['review', 'review'])
  assert.deepEqual(priorities(['README.md', 'package.json'], 'Ask for a decision'), ['skim', 'skim'])
  assert.deepEqual(priorities(['README.md', 'package.json'], 'docs: explain the decision'), ['review', 'skim'])
  assert.deepEqual(priorities(['README.md', 'package.json'], 'Update the README'), ['review', 'skim'])
  assert.deepEqual(priorities(['README.md', 'package.json'], 'Fix the Docker image'), ['skim', 'skim'])
})

test("Jev's goal, when there is one, decides in place of the title whether docs files are reviewed", () => {
  const files = ['README.md', 'package.json'].map((path): { path: string; status: 'modified' } => ({ path, status: 'modified' }))
  const stored = { ...defaultSettings, choices: {} }
  assert.deepEqual(labelsFor(files, stored, 'Fix the Docker image', 'docs').map(({ priority }) => priority), ['review', 'skim'])
  assert.deepEqual(labelsFor(files, stored, 'Update the README', 'refactor').map(({ priority }) => priority), ['skim', 'skim'])
})
