import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Plan } from '../src/contract/plan.ts'
import type { PageRow, PullRequest, ReviewFile, SemanticChange } from '../src/contract/pullrequest.ts'
import type { Description } from '../src/contract/vocabulary.ts'
import { defaultSettings } from '../src/core/choices.ts'
import type { Models } from '../src/core/models/models.ts'
import { startReview, type Context, type Reviewer } from '../src/core/review.ts'

const header = (text: string): PageRow => ({
  left: undefined,
  right: undefined,
  header: text,
  texts: { left: undefined, right: undefined },
})

const line = (left: number | undefined, right: number | undefined, before?: string, after?: string): PageRow => ({
  left,
  right,
  header: undefined,
  texts: { left: before, right: after },
})

const file = (path: string, additions: number, deletions: number, rows: PageRow[] | undefined): ReviewFile => ({
  path,
  status: 'modified',
  additions,
  deletions,
  rows,
  changes: [],
  unread: false,
  text: 'written by hand',
})

const pullRequest = (files: ReviewFile[]): PullRequest => ({
  title: 'Retry uploads that fail (ABC-12)',
  conversation: { description: 'Uploads are retried three times.', branch: 'sam/abc-12-retry' },
  commits: 'read',
  files,
})

const context = (asking: boolean, settings = defaultSettings): Context => ({
  settings,
  choices: {},
  hunkLabels: undefined,
  comparison: undefined,
  asking,
  withIntent: asking,
})

const reviewer: Reviewer = { focus: undefined, showAll: false, opened: new Set(), closed: new Set() }

const silent: Models = {
  intent: () => Promise.reject(new Error('not asked')),
  goal: () => Promise.reject(new Error('not asked')),
  core: () => Promise.reject(new Error('not asked')),
  run: () => Promise.reject(new Error('not asked')),
  generated: () => Promise.reject(new Error('not asked')),
}

const settled = async (plan: () => Plan, attempts = 50): Promise<Plan> => {
  const current = plan()
  if (!current.waiting) return current
  if (attempts === 0) throw new Error('the plan never settled')
  await new Promise((resolve) => setTimeout(resolve, 0))
  return settled(plan, attempts - 1)
}

const upload = file('src/upload.ts', 2, 1, [
  header('@@ -1,7 +1,8 @@'),
  line(1, 1, 'const x = 1', 'const x = 1'),
  line(2, 2, "-import a from 'a'", "+import a from './a'"),
  line(3, 3, 'one()', 'one()'),
  line(4, 4, 'two()', 'two()'),
  line(5, 5, 'three()', 'three()'),
  line(6, 6, 'four()', 'four()'),
  line(7, 7, 'send()', 'send()'),
  line(undefined, 8, undefined, '+retry()'),
])

const guide = file('docs/guide.md', 4, 0, undefined)

const lock = file('package-lock.json', 14, 14, undefined)

test('without a model, files are grouped by path and the groups to skim are folded', () => {
  const review = startReview(silent, () => undefined)
  const plan = review.plan(pullRequest([upload, guide, lock]), context(false), reviewer)
  assert.deepEqual(
    plan.files.map(({ path, group, priority, fold, bars }) => ({ path, group, priority, fold, bars })),
    [
      { path: 'src/upload.ts', group: 'production', priority: 'review', fold: false, bars: [] },
      { path: 'docs/guide.md', group: 'docs', priority: 'skim', fold: true, bars: [] },
      { path: 'package-lock.json', group: 'generated', priority: 'skim', fold: true, bars: [] },
    ],
  )
  assert.deepEqual(
    plan.sections.map(({ heading, entries }) => `${heading}: ${entries.map(({ file: entry }) => entry.path).join(', ')}`),
    ['Production · review: src/upload.ts', 'Docs: docs/guide.md', 'Generated: package-lock.json'],
  )
  assert.equal(plan.focus, 'feature/fix')
  assert.equal(plan.waiting, false)
  assert.deepEqual(plan.linesLeft, { additions: 2, deletions: 1 })
  assert.deepEqual(plan.wanted, { conversation: false, changes: [], texts: [], diffs: [] })
})

test('asks the models through their interface and plans from what they answer', async () => {
  const asked: string[] = []
  const models: Models = {
    intent: (title, description, branch) => {
      asked.push(`intent ${title} | ${description} | ${branch}`)
      return Promise.resolve({ intent: 'Retry failed uploads.', ticket: 'ABC-12' })
    },
    goal: (_title, _description, files) => {
      asked.push(`goal ${files.map(({ path, group }) => `${path}=${group}`).join(' ')}`)
      return Promise.resolve({ focus: 'feature/fix', confidence: 0.9 })
    },
    core: (intent, { path }) => {
      asked.push(`core ${intent} ${path}`)
      return Promise.resolve(path === 'src/upload.ts' ? 0.9 : 0.1)
    },
    run: (_title, { path }, _changes, hunk, diff) => {
      asked.push(`run ${path} ${hunk} ${JSON.stringify(diff)}`)
      const imports = diff.includes('import')
      return Promise.resolve({
        description: { label: imports ? 'imports' : 'behaviour change', priority: imports ? 'skim' : 'review' },
        skim: imports ? 0.95 : 0.02,
      })
    },
    generated: (path) => {
      asked.push(`generated ${path}`)
      return Promise.resolve(false)
    },
  }
  const review = startReview(models, () => undefined)
  const plan = await settled(() => review.plan(pullRequest([upload, guide, lock]), context(true), reviewer))
  assert.equal(plan.intentNote, 'Retry failed uploads. (with ticket ABC-12)')
  assert.equal(plan.goalNote, 'Jev: feature/fix 0.90')
  assert.equal(plan.decision, 'Core: src/upload.ts 0.90. Other files fold by group.')
  assert.equal(plan.problem, '')
  const [code, docs, generated] = plan.files
  assert.deepEqual(
    { note: code?.note, folded: code?.folded, bars: code?.bars },
    {
      note: 'intent 0.90',
      folded: false,
      bars: [
        {
          kind: 'run',
          range: { oldStart: 2, oldLength: 1, newStart: 2, newLength: 1 },
          text: '… imports · Jev 0.95 …',
          title: '1 line hidden · Show',
        },
      ],
    },
  )
  assert.deepEqual([docs?.folded, generated?.folded], [true, true])
  assert.deepEqual(plan.linesLeft, { additions: 1, deletions: 0 })
  assert.deepEqual(asked.toSorted(), [
    'core Retry failed uploads. docs/guide.md',
    'core Retry failed uploads. package-lock.json',
    'core Retry failed uploads. src/upload.ts',
    'generated docs/guide.md',
    'generated src/upload.ts',
    'goal src/upload.ts=production docs/guide.md=docs package-lock.json=generated',
    'intent Retry uploads that fail (ABC-12) | Uploads are retried three times. | sam/abc-12-retry',
    'run src/upload.ts @@ -1,7 +1,8 @@ " const x = 1\\n-import a from \'a\'\\n+import a from \'./a\'\\n one()\\n two()\\n three()"',
    'run src/upload.ts @@ -1,7 +1,8 @@ " three()\\n four()\\n send()\\n+retry()"',
  ])
})

test('a question that names a file waits until the file is known to be generated or not', async () => {
  const asked: string[] = []
  const models: Models = {
    ...silent,
    goal: (_title, _description, files) => {
      asked.push(`goal ${files.map(({ path, group }) => `${path}=${group}`).join(' ')}`)
      return Promise.resolve({ focus: 'feature/fix', confidence: 0.9 })
    },
    generated: (path) => Promise.resolve(path === 'src/client.ts'),
  }
  const client = file('src/client.ts', 9, 0, undefined)
  const review = startReview(models, () => undefined)
  const unread = pullRequest([{ ...client, text: undefined }])
  assert.deepEqual(review.plan(unread, { ...context(true), withIntent: false }, reviewer).wanted.texts, ['src/client.ts'])
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.deepEqual(asked, [])
  const plan = await settled(() => review.plan(pullRequest([client]), { ...context(true), withIntent: false }, reviewer))
  assert.deepEqual(asked, ['goal src/client.ts=generated'])
  assert.deepEqual(
    plan.files.map(({ group, fold }) => ({ group, fold })),
    [{ group: 'generated', fold: false }],
  )
})

const movedWithin = [
  header('@@ -1,5 +1,5 @@'),
  line(1, undefined, '-function a() {', undefined),
  line(2, undefined, '-  one()', undefined),
  line(3, undefined, '-  two()', undefined),
  line(4, undefined, '-}', undefined),
  line(5, 1, 'keep()', 'keep()'),
  line(undefined, 2, undefined, '+function a() {'),
  line(undefined, 3, undefined, '+  one()'),
  line(undefined, 4, undefined, '+  two()'),
  line(undefined, 5, undefined, '+}'),
]

test('hides a hunk that only moves lines when moved code is skimmed, unless it holds a deleted body', async () => {
  const moved = pullRequest([file('src/a.ts', 4, 4, movedWithin), upload])
  const skimming = startReview(silent, () => undefined)
  const first = skimming.plan(moved, context(false), reviewer)
  assert.deepEqual(
    first.files[0]?.bars.map(({ kind, text }) => ({ kind, text })),
    [{ kind: 'hunk', text: 'moved code: the same lines, moved within this hunk · 9 lines hidden · Show' }],
  )
  const skimmed = await settled(() => skimming.plan(moved, context(false), reviewer))
  assert.deepEqual(
    skimmed.files.map(({ note, priority, fold }) => ({ note, priority, fold })),
    [
      { note: 'all changes skimmed: moved code 2', priority: 'skim', fold: true },
      { note: '', priority: 'review', fold: false },
    ],
  )
  assert.deepEqual(skimmed.linesLeft, { additions: 2, deletions: 1 })

  const reviewed = defaultSettings.catalogue.map(
    (entry): Description => (entry.label === 'moved code' ? { label: entry.label, priority: 'review' } : entry),
  )
  const reading = startReview(silent, () => undefined)
  const read = await settled(() => reading.plan(moved, context(false, { ...defaultSettings, catalogue: reviewed }), reviewer))
  assert.deepEqual(
    read.files.map(({ bars, fold }) => ({ bars, fold })),
    [
      { bars: [], fold: false },
      { bars: [], fold: false },
    ],
  )

  const deleted: SemanticChange = {
    path: 'src/a.ts',
    changeType: 'deleted',
    entityType: 'function',
    name: 'a',
    oldName: undefined,
    startLine: 1,
    endLine: 4,
    cosmetic: false,
    content: 'function a() {\n  one()\n  two()\n}',
  }
  const withBody = pullRequest([{ ...file('src/a.ts', 4, 4, movedWithin), changes: [deleted] }, upload])
  const keeping = startReview(silent, () => undefined)
  const holding = await settled(() => keeping.plan(withBody, context(false), reviewer))
  assert.deepEqual(
    holding.files.map(({ bars }) => bars.map(({ kind, range, text }) => ({ kind, range, text }))),
    [
      [
        {
          kind: 'deleted',
          range: { oldStart: 2, oldLength: 2, newStart: 0, newLength: 0 },
          text: '… deleted body of a …',
        },
      ],
      [],
    ],
  )
  assert.deepEqual(holding.linesLeft, { additions: 6, deletions: 3 })
})
