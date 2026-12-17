import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PageRow } from '../../src/contract/pullrequest.ts'
import type { Models, RunAnswer } from '../../src/core/models/models.ts'
import { startReview } from '../../src/core/review.ts'
import {
  addedLine,
  context,
  file,
  header,
  line,
  nextTurn,
  planned,
  pullRequest,
  recording,
  review,
  reviewer,
  sectionsOf,
  settled,
} from './support.ts'

// The contract between the core and the models: what is asked, when, how often, and what the plan makes of each answer, a failed one included.

const skimmed = (label: string, skim = 0.95): RunAnswer => ({ description: { label, priority: 'skim' }, skim })

const reviewed: RunAnswer = { description: { label: 'behaviour change', priority: 'review' }, skim: 0.02 }

test('asks each question once, however often the plan is made', async () => {
  const { models, asked } = recording()
  const asking = review(models)
  const files = pullRequest([file('src/upload.ts'), file('docs/guide.md')])
  await settled(() => asking.plan(files, context(), reviewer()))
  Array.from({ length: 5 }, () => asking.plan(files, context(), reviewer()))
  await nextTurn()
  assert.deepEqual(asked.toSorted(), [
    'core docs/guide.md',
    'core src/upload.ts',
    'generated docs/guide.md',
    'generated src/upload.ts',
    'goal src/upload.ts docs/guide.md',
    'intent Retry uploads that fail',
    'run src/upload.ts @@ -1,1 +1,2 @@',
  ])
})

test('without the intent setting, neither the intent nor the files against it are asked', async () => {
  const { models, asked } = recording()
  const asking = review(models)
  const plan = await settled(() =>
    asking.plan(pullRequest([file('src/upload.ts')]), context({ withIntent: false }), reviewer()),
  )
  assert.deepEqual(
    asked.filter((question) => question.startsWith('intent') || question.startsWith('core')),
    [],
  )
  assert.equal(plan.intentNote, '')
  assert.equal(plan.decision, '')
})

test('scores files against the intent only once every file is read, and notes each score', async () => {
  const { models, asked } = recording({ core: (_intent, { path }) => Promise.resolve(path === 'src/upload.ts' ? 0.9 : 0.2) })
  const asking = review(models)
  asking.plan(pullRequest([file('src/upload.ts'), file('src/retry.ts', { changes: undefined })]), context(), reviewer())
  await nextTurn()
  assert.deepEqual(
    asked.filter((question) => question.startsWith('core')),
    [],
  )
  const plan = await settled(() => asking.plan(pullRequest([file('src/upload.ts'), file('src/retry.ts')]), context(), reviewer()))
  assert.deepEqual(
    plan.files.map(({ path, note }) => ({ path, note })),
    [
      { path: 'src/upload.ts', note: 'intent 0.90' },
      { path: 'src/retry.ts', note: 'intent 0.20' },
    ],
  )
  assert.equal(plan.decision, 'Core: src/upload.ts 0.90. Other files fold by group.')
})

test('with no code that carries the intent, opens the files that do, so they are read', async () => {
  const { models } = recording({ core: (_intent, { path }) => Promise.resolve(path === 'src/upload.test.ts' ? 0.7 : 0.1) })
  const asking = review(models)
  const plan = await settled(() =>
    asking.plan(pullRequest([file('src/upload.test.ts'), file('package-lock.json')]), context(), reviewer()),
  )
  assert.deepEqual(
    plan.files.map(({ path, priority, fold }) => ({ path, priority, fold })),
    [
      { path: 'src/upload.test.ts', priority: 'review', fold: false },
      { path: 'package-lock.json', priority: 'skim', fold: true },
    ],
  )
  assert.equal(plan.decision, 'No core code. Opened for the intent: src/upload.test.ts 0.70.')
})

test('a score that cannot be read leaves the file as its group says', async () => {
  const { models } = recording({ core: () => Promise.resolve(undefined) })
  const asking = review(models)
  const plan = await settled(() => asking.plan(pullRequest([file('src/upload.ts')]), context(), reviewer()))
  assert.equal(planned(plan, 'src/upload.ts').note, '')
  assert.equal(plan.problem, '')
})

test('a failed intent is noted, and no file is scored against it', async () => {
  const { models, asked } = recording({ intent: () => Promise.reject(new Error('the gateway timed out')) })
  const asking = review(models)
  const plan = await settled(() => asking.plan(pullRequest([file('src/upload.ts')]), context(), reviewer()))
  assert.equal(plan.intentNote, 'Intent not found: the gateway timed out')
  assert.equal(plan.decision, '')
  assert.deepEqual(
    asked.filter((question) => question.startsWith('core')),
    [],
  )
  assert.equal(planned(plan, 'src/upload.ts').fold, false)
})

test('a failed goal is noted, and the focus is found from the files', async () => {
  const { models } = recording({ goal: () => Promise.reject(new Error('no answer')) })
  const asking = review(models)
  const plan = await settled(() =>
    asking.plan(pullRequest([file('docs/guide.md', { additions: 40 })]), context({ withIntent: false }), reviewer()),
  )
  assert.equal(plan.goalNote, 'Jev: no answer')
  assert.equal(plan.focus, 'docs')
})

test('a goal given with little confidence is noted but not followed', async () => {
  const { models } = recording({ goal: () => Promise.resolve({ focus: 'tests', confidence: 0.3 }) })
  const asking = review(models)
  const plan = await settled(() =>
    asking.plan(pullRequest([file('src/upload.ts'), file('src/upload.test.ts')]), context({ withIntent: false }), reviewer()),
  )
  assert.equal(plan.goalNote, 'Jev: unsure (tests 0.30)')
  assert.equal(plan.focus, 'feature/fix')
  assert.deepEqual(sectionsOf(plan), ['Production · review: src/upload.ts', 'Unit tests: src/upload.test.ts'])
})

test('a goal given with confidence sets the focus, and the sections follow it', async () => {
  const { models } = recording({ goal: () => Promise.resolve({ focus: 'tests', confidence: 0.8 }) })
  const asking = review(models)
  const plan = await settled(() =>
    asking.plan(pullRequest([file('src/upload.ts'), file('src/upload.test.ts')]), context({ withIntent: false }), reviewer()),
  )
  assert.equal(plan.focus, 'tests')
  assert.deepEqual(sectionsOf(plan), ['Unit tests: src/upload.test.ts', 'Production · review: src/upload.ts'])
  assert.equal(planned(plan, 'src/upload.test.ts').fold, false)
})

test('a file the model calls generated is grouped so, and none of its runs is asked about', async () => {
  const { models, asked } = recording({ generated: (path) => Promise.resolve(path === 'src/schema.ts') })
  const asking = review(models)
  const plan = await settled(() =>
    asking.plan(pullRequest([file('src/upload.ts'), file('src/schema.ts')]), context({ withIntent: false }), reviewer()),
  )
  assert.deepEqual(
    (({ group, priority, fold }) => ({ group, priority, fold }))(planned(plan, 'src/schema.ts')),
    { group: 'generated', priority: 'skim', fold: true },
  )
  assert.deepEqual(
    asked.filter((question) => question.startsWith('run')),
    ['run src/upload.ts @@ -1,1 +1,2 @@'],
  )
})

test('does not ask whether a renamed file, or one whose group the reviewer chose, is generated', async () => {
  const { models, asked } = recording()
  const asking = review(models)
  await settled(() =>
    asking.plan(
      pullRequest([file('src/a.ts'), file('src/b.ts', { status: 'renamed' }), file('src/c.ts'), file('yarn.lock')]),
      context({ withIntent: false, choices: { 'src/c.ts': { group: 'tooling' } } }),
      reviewer(),
    ),
  )
  assert.deepEqual(
    asked.filter((question) => question.startsWith('generated')),
    ['generated src/a.ts'],
  )
})

const twoRuns: PageRow[] = [
  header('@@ -1,9 +1,9 @@'),
  line(1, undefined, "-import a from 'a'", undefined),
  line(undefined, 1, undefined, "+import a from './a'"),
  line(2, 2, 'one()', 'one()'),
  line(3, 3, 'two()', 'two()'),
  line(4, 4, 'three()', 'three()'),
  line(5, 5, 'four()', 'four()'),
  line(6, 6, 'five()', 'five()'),
  line(7, 7, 'six()', 'six()'),
  line(8, 8, 'seven()', 'seven()'),
  line(9, undefined, '-send()', undefined),
  line(undefined, 9, undefined, '+retry(send)'),
]

const runsAnswered = (answer: (diff: string) => RunAnswer | undefined): Partial<Models> => ({
  run: (_title, _file, _changes, _header, diff) => Promise.resolve(answer(diff)),
})

test('hides a run Jev surely skims behind a bar that says why, and counts it out of the lines left', async () => {
  const { models } = recording(runsAnswered((diff) => (diff.includes('import') ? skimmed('imports') : reviewed)))
  const asking = review(models)
  const plan = await settled(() =>
    asking.plan(pullRequest([file('src/upload.ts', { additions: 2, deletions: 2, rows: twoRuns })]), context({ withIntent: false }), reviewer()),
  )
  assert.deepEqual(planned(plan, 'src/upload.ts').bars, [
    {
      kind: 'run',
      range: { oldStart: 1, oldLength: 1, newStart: 1, newLength: 1 },
      text: '… imports · Jev 0.95 …',
      title: '2 lines hidden · Show',
    },
  ])
  assert.deepEqual(plan.linesLeft, { additions: 1, deletions: 1 })
})

test('leaves a run shown when Jev is not sure enough it is to skim, or cannot be read', async () => {
  const { models } = recording(runsAnswered((diff) => (diff.includes('import') ? skimmed('imports', 0.6) : undefined)))
  const asking = review(models)
  const plan = await settled(() =>
    asking.plan(pullRequest([file('src/upload.ts', { additions: 2, deletions: 2, rows: twoRuns })]), context({ withIntent: false }), reviewer()),
  )
  assert.deepEqual(planned(plan, 'src/upload.ts').bars, [])
  assert.deepEqual(plan.linesLeft, { additions: 2, deletions: 2 })
  assert.equal(plan.problem, '')
})

test('a question about a run that fails is counted in the toolbar, and its lines stay shown', async () => {
  const { models } = recording({ run: () => Promise.reject(new Error('rate limited')) })
  const asking = review(models)
  const plan = await settled(() =>
    asking.plan(pullRequest([file('src/upload.ts', { additions: 2, deletions: 2, rows: twoRuns })]), context({ withIntent: false }), reviewer()),
  )
  assert.equal(plan.problem, '2 questions to Jev got no answer.')
  assert.deepEqual(planned(plan, 'src/upload.ts').bars, [])
  assert.equal(plan.waiting, false)
})

test('a file whose every run is skimmed is noted, skimmed and folded in the next plan', async () => {
  const { models } = recording(runsAnswered((diff) => (diff.includes('register') ? skimmed('wiring', 0.9) : reviewed)))
  const asking = review(models)
  const files = pullRequest([file('src/wire.ts', { rows: addedLine('register(upload)') }), file('src/upload.ts', { rows: twoRuns })])
  const plan = await settled(() => asking.plan(files, context({ withIntent: false }), reviewer()))
  assert.deepEqual(
    plan.files.map(({ path, note, priority, fold }) => ({ path, note, priority, fold })),
    [
      { path: 'src/wire.ts', note: 'all changes skimmed: wiring 1', priority: 'skim', fold: true },
      { path: 'src/upload.ts', note: '', priority: 'review', fold: false },
    ],
  )
  assert.deepEqual(sectionsOf(plan), ['Production · review: src/upload.ts', 'Production · skim: src/wire.ts'])
})

test('never folds every file: when all would be, the one that best carries the intent stays open and shown whole', async () => {
  const { models } = recording({
    ...runsAnswered(() => skimmed('wiring', 0.9)),
    core: (_intent, { path }) => Promise.resolve(path === 'src/upload.ts' ? 0.4 : 0.1),
  })
  const asking = review(models)
  const files = pullRequest([file('src/wire.ts', { rows: addedLine('register(upload)') }), file('src/upload.ts')])
  const plan = await settled(() => asking.plan(files, context(), reviewer()))
  assert.deepEqual(
    plan.files.map(({ path, priority, fold, bars }) => ({ path, priority, fold, bars: bars.length })),
    [
      { path: 'src/wire.ts', priority: 'skim', fold: true, bars: 0 },
      { path: 'src/upload.ts', priority: 'review', fold: false, bars: 0 },
    ],
  )
  assert.equal(plan.decision, 'Every file would be folded. Opened: src/upload.ts 0.40.')
  assert.deepEqual(plan.linesLeft, { additions: 1, deletions: 0 })
})

test('asks the models at most 16 questions at a time', async () => {
  const waiting: (() => void)[] = []
  const held = recording({
    generated: () =>
      new Promise((resolve) => {
        waiting.push(() => {
          resolve(false)
        })
      }),
  })
  const asking = startReview(held.models, () => undefined)
  const many = pullRequest(Array.from({ length: 40 }, (_, index) => file(`src/file${String(index)}.ts`)))
  asking.plan(many, context({ withIntent: false }), reviewer())
  await nextTurn()
  assert.equal(waiting.length, 16)
  waiting.splice(0, 4).forEach((answer) => {
    answer()
  })
  await nextTurn()
  assert.equal(waiting.length, 16)
})

test('tells its caller each time an answer comes in, so the page can be planned again', async () => {
  const { models } = recording()
  const changes: number[] = []
  const asking = startReview(models, () => changes.push(changes.length))
  asking.plan(pullRequest([file('src/upload.ts')]), context({ withIntent: false }), reviewer())
  await nextTurn()
  assert.ok(changes.length > 0)
})
