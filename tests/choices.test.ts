import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  defaultSettings,
  parseCatalogue,
  parseChoices,
  parsePullRequestChoices,
  parseSettings,
  pullRequestKey,
} from '../src/choices.ts'
import { labelsFor } from '../src/labels.ts'

test('keys choices by repository and pull request', () => {
  assert.equal(pullRequestKey('/vitejs/vite/pull/24206/changes'), '/vitejs/vite/pull/24206')
  assert.equal(pullRequestKey('/vitejs/vite/pull/24206/changes/abc..def'), '/vitejs/vite/pull/24206')
  assert.equal(pullRequestKey('/vitejs/vite/pull/24206'), undefined)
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
  const files = [{ path: 'src/a.ts' }, { path: 'src/b.ts' }, { path: 'src/c.ts' }, { path: 'README.md' }]
  const labels = labelsFor(files, {
    ...defaultSettings,
    choices: {
      'src/a.ts': { group: 'docs' },
      'src/b.ts': { description: 'comments only' },
      'src/c.ts': { description: 'comments only', priority: 'review' },
      'README.md': { description: '' },
    },
  })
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
  const labels = labelsFor([{ path: 'src/a.ts' }, { path: 'src/b.ts' }], {
    pathRules: { ...defaultSettings.pathRules, docs: ['src/a.ts'] },
    catalogue: [{ label: 'logging', priority: 'skim' }],
    choices: { 'src/b.ts': { description: 'logging' } },
  })
  assert.deepEqual(
    labels.map(({ group, description, priority }) => [group, description?.label, priority]),
    [
      ['docs', undefined, 'skim'],
      ['production', 'logging', 'skim'],
    ],
  )
})
