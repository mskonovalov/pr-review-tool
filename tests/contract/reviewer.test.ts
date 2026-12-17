import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HunkLabels } from '../../src/core/hunks.ts'
import type { RunAnswer } from '../../src/core/models/models.ts'
import { addedLine, context, file, planned, pullRequest, recording, review, reviewer, sectionsOf, settled, signedOut } from './support.ts'

// The contract between the core and what the reviewer did or chose: the focus, Show all, files opened or collapsed, choices and settings.

const wiring: RunAnswer = { description: { label: 'wiring', priority: 'skim' }, skim: 0.9 }

const mixed = pullRequest([file('src/upload.ts'), file('src/upload.test.ts'), file('docs/guide.md'), file('yarn.lock')])

test('the focus the reviewer chose wins over the one found', async () => {
  const { models } = recording({ goal: () => Promise.resolve({ focus: 'feature/fix', confidence: 0.9 }) })
  const asking = review(models)
  const plan = await settled(() => asking.plan(mixed, context({ withIntent: false }), reviewer({ focus: 'docs' })))
  assert.equal(plan.focus, 'docs')
  assert.deepEqual(sectionsOf(plan), [
    'Docs: docs/guide.md',
    'Production · review: src/upload.ts',
    'Unit tests: src/upload.test.ts',
    'Generated: yarn.lock',
  ])
  assert.equal(planned(plan, 'docs/guide.md').fold, false)
})

test('Show all leaves every file open with no bars, asks nothing about runs, and does not wait', async () => {
  const { models, asked } = recording({ run: () => Promise.resolve(wiring) })
  const asking = review(models)
  const plan = await settled(() =>
    asking.plan(
      pullRequest([...mixed.files, file('src/retry.ts', { changes: undefined })]),
      context({ withIntent: false }),
      reviewer({ showAll: true }),
    ),
  )
  assert.deepEqual(plan.sections, [])
  assert.deepEqual(
    plan.files.filter(({ fold, folded, bars }) => fold || folded || bars.length > 0),
    [],
  )
  assert.deepEqual(plan.wanted.changes, [])
  assert.equal(plan.waiting, false)
  assert.deepEqual(
    asked.filter((question) => question.startsWith('run')),
    [],
  )
  assert.deepEqual(plan.linesLeft, { additions: 5, deletions: 0 })
})

test('a file the reviewer opened is not folded, whatever its priority', () => {
  const plan = review().plan(
    pullRequest([file('src/upload.ts'), file('yarn.lock', { additions: 7, deletions: 3 })]),
    signedOut,
    reviewer({ opened: new Set(['yarn.lock']) }),
  )
  assert.deepEqual(
    (({ priority, fold, folded }) => ({ priority, fold, folded }))(planned(plan, 'yarn.lock')),
    { priority: 'skim', fold: false, folded: false },
  )
})

test('a file opened by hand whose changes are all skimmed is shown whole, with no bars', async () => {
  const { models } = recording({
    run: (_title, _file, _changes, _header, diff) =>
      Promise.resolve(diff.includes('register') ? wiring : { description: { label: 'behaviour change', priority: 'review' }, skim: 0 }),
  })
  const asking = review(models)
  const files = pullRequest([file('src/upload.ts'), file('src/wire.ts', { rows: addedLine('register(upload)') })])
  await settled(() => asking.plan(files, context({ withIntent: false }), reviewer()))
  const opened = asking.plan(files, context({ withIntent: false }), reviewer({ opened: new Set(['src/wire.ts']) }))
  assert.deepEqual(
    (({ note, fold, bars }) => ({ note, fold, bars }))(planned(opened, 'src/wire.ts')),
    { note: 'all changes skimmed: wiring 1', fold: false, bars: [] },
  )
})

test('a file the reviewer or GitHub collapsed is folded without being a fold of the arrangement', () => {
  const plan = review().plan(
    pullRequest([file('src/upload.ts'), file('src/retry.ts')]),
    signedOut,
    reviewer({ closed: new Set(['src/retry.ts']) }),
  )
  assert.deepEqual(
    (({ fold, folded, bars }) => ({ fold, folded, bars }))(planned(plan, 'src/retry.ts')),
    { fold: false, folded: true, bars: [] },
  )
  // Collapsed is not left out: its lines are still to read.
  assert.deepEqual(plan.linesLeft, { additions: 2, deletions: 0 })
})

test("the reviewer's choice of group, description and priority wins over the path rules", () => {
  const plan = review().plan(
    pullRequest([file('src/upload.ts'), file('src/client.ts'), file('docs/guide.md')]),
    signedOut,
    reviewer(),
  )
  const chosen = review().plan(
    pullRequest([file('src/upload.ts'), file('src/client.ts'), file('docs/guide.md')]),
    context({
      asking: false,
      withIntent: false,
      choices: {
        'src/client.ts': { group: 'generated' },
        'docs/guide.md': { priority: 'review' },
        'src/upload.ts': { description: 'wiring' },
      },
    }),
    reviewer(),
  )
  const labels = (from: typeof plan) => from.files.map(({ path, group, priority }) => `${path} ${group} ${priority}`)
  assert.deepEqual(labels(plan), [
    'src/upload.ts production review',
    'src/client.ts production review',
    'docs/guide.md docs skim',
  ])
  assert.deepEqual(labels(chosen), [
    'src/upload.ts production skim',
    'src/client.ts generated skim',
    'docs/guide.md docs review',
  ])
  assert.deepEqual(planned(chosen, 'src/upload.ts').description, { label: 'wiring', priority: 'skim' })
})

test('the path rules in the settings decide the groups', () => {
  const settings = { ...context().settings, pathRules: { ...context().settings.pathRules, docs: ['notes/**'] } }
  const plan = review().plan(
    pullRequest([file('notes/plan.txt'), file('docs/guide.md')]),
    context({ asking: false, withIntent: false, settings }),
    reviewer(),
  )
  assert.deepEqual(
    plan.files.map(({ path, group }) => `${path} ${group}`),
    ['notes/plan.txt docs', 'docs/guide.md production'],
  )
})

const commit = (digit: string) => digit.repeat(40)

const labels: HunkLabels = {
  base: commit('a'),
  head: commit('b'),
  hunks: [
    {
      path: 'src/upload.ts',
      range: { oldStart: 1, oldLength: 1, newStart: 1, newLength: 2 },
      description: 'imports',
      priority: 'skim',
      reason: 'kept',
    },
  ],
}

test('a hunk kept as skimmed for the same two commits is hidden behind a bar; for other commits it is not', () => {
  const kept = (comparison: { base: string; head: string }) =>
    review().plan(
      pullRequest([file('src/upload.ts'), file('src/retry.ts')]),
      context({ asking: false, withIntent: false, hunkLabels: labels, comparison }),
      reviewer(),
    )
  assert.deepEqual(planned(kept({ base: commit('a'), head: commit('b') }), 'src/upload.ts').bars, [
    {
      kind: 'hunk',
      range: { oldStart: 1, oldLength: 1, newStart: 1, newLength: 2 },
      text: 'imports: kept · 2 lines hidden · Show',
      title: '',
    },
  ])
  assert.deepEqual(planned(kept({ base: commit('a'), head: commit('c') }), 'src/upload.ts').bars, [])
})
