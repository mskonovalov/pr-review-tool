import assert from 'node:assert/strict'
import { test } from 'node:test'
import { categories } from '../src/github/view/categories.ts'
import type { FileLabels } from '../src/contract/plan.ts'
import type { Group, Priority } from '../src/contract/vocabulary.ts'

const file = (path: string, group: Group, priority: Priority): FileLabels & { path: string } => ({
  path,
  group,
  priority,
  description: undefined,
})

const files = [
  file('README.md', 'docs', 'skim'),
  file('src/a.spec.ts', 'unit tests', 'skim'),
  file('src/types.ts', 'production', 'skim'),
  file('package.json', 'tooling', 'skim'),
  file('main.tf', 'infra', 'review'),
  file('src/a.ts', 'production', 'review'),
  file('pnpm-lock.yaml', 'generated', 'skim'),
]

const shape = (toggled: Group[]) =>
  categories(files, new Set(toggled)).map(({ group, files: inGroup, open }) => ({
    group,
    paths: inGroup.map(({ path }) => path),
    open,
  }))

test('puts infra and production first and open, then tooling and generated, then tests and docs, all closed', () => {
  assert.deepEqual(shape([]), [
    { group: 'infra', paths: ['main.tf'], open: true },
    { group: 'production', paths: ['src/a.ts', 'src/types.ts'], open: true },
    { group: 'tooling', paths: ['package.json'], open: false },
    { group: 'generated', paths: ['pnpm-lock.yaml'], open: false },
    { group: 'unit tests', paths: ['src/a.spec.ts'], open: false },
    { group: 'docs', paths: ['README.md'], open: false },
  ])
})

test('a toggled category is the opposite of its default', () => {
  assert.deepEqual(
    shape(['production', 'docs']).map(({ group, open }) => [group, open]),
    [
      ['infra', true],
      ['production', false],
      ['tooling', false],
      ['generated', false],
      ['unit tests', false],
      ['docs', true],
    ],
  )
})
