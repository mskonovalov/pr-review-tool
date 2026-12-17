import assert from 'node:assert/strict'
import { test } from 'node:test'
import { context, file, nextTurn, planned, pullRequest, recording, review, reviewer, settled, signedOut } from './support.ts'

// The contract between the core and the input: the plan names what to read next, and waits while something is awaited.

test('waits, and decides nothing about the intent, until it is known whether the models can be asked', () => {
  const plan = review().plan(pullRequest([file('src/upload.ts')]), context({ asking: undefined }), reviewer())
  assert.equal(plan.waiting, true)
  assert.equal(plan.decision, '')
  assert.equal(planned(plan, 'src/upload.ts').note, '')
})

test('a plan of a pull request read in full, for a reviewer not signed in, wants nothing and does not wait', () => {
  const plan = review().plan(pullRequest([file('src/upload.ts'), file('docs/guide.md')]), signedOut, reviewer())
  assert.equal(plan.waiting, false)
  assert.deepEqual(plan.wanted, { conversation: false, changes: [], texts: [], diffs: [] })
  assert.equal(plan.problem, '')
})

test('wants the conversation only when the models can be asked', async () => {
  const unread = pullRequest([file('src/upload.ts')], { conversation: undefined })
  assert.equal(review().plan(unread, signedOut, reviewer()).wanted.conversation, false)
  const { models, asked } = recording()
  assert.equal(review(models).plan(unread, context(), reviewer()).wanted.conversation, true)
  await nextTurn()
  // The intent is asked from the conversation, so not before it is read; nothing else needs it.
  assert.deepEqual(asked, ['generated src/upload.ts'])
})

test('while the commits are being read, it waits and asks nothing about a file, but already asks for the intent', async () => {
  const { models, asked } = recording()
  const pending = pullRequest([file('src/upload.ts', { changes: undefined, rows: undefined, text: undefined })], {
    commits: 'reading',
  })
  const plan = review(models).plan(pending, context(), reviewer())
  assert.equal(plan.waiting, true)
  // The diff is the page's, so it can be read without the commits.
  assert.deepEqual(plan.wanted, { conversation: false, changes: [], texts: [], diffs: ['src/upload.ts'] })
  await nextTurn()
  assert.deepEqual(asked, ['intent Retry uploads that fail'])
})

test('when the commits cannot be read, it groups by path, says so, and does not wait for any answer', async () => {
  const { models, asked } = recording()
  const unreadable = pullRequest(
    [file('src/upload.ts', { changes: undefined, text: undefined }), file('package-lock.json', { rows: undefined })],
    { commits: 'unread' },
  )
  const unreading = review(models)
  const plan = await settled(() => unreading.plan(unreadable, context({ withIntent: false }), reviewer()))
  assert.equal(
    plan.problem,
    'Limelight could not read the commits of this diff, so it read no file and asked nothing: files are only grouped by path.',
  )
  assert.deepEqual(plan.wanted.changes, [])
  assert.deepEqual(plan.wanted.texts, [])
  assert.deepEqual(
    plan.files.map(({ path, group, fold }) => ({ path, group, fold })),
    [
      { path: 'src/upload.ts', group: 'production', fold: false },
      { path: 'package-lock.json', group: 'generated', fold: true },
    ],
  )
  // No question that needs a file's text, or every file read, is put.
  assert.deepEqual(
    asked.filter((question) => !question.startsWith('run ')),
    [],
  )
})

test('wants the semantic changes of parsed files only, those shown open first', () => {
  const unread = { changes: undefined }
  const plan = review().plan(
    pullRequest([
      file('src/upload.test.ts', unread),
      file('src/upload.ts', unread),
      file('docs/guide.md', unread),
      file('src/styles.css', unread),
    ]),
    signedOut,
    reviewer(),
  )
  assert.deepEqual(plan.wanted.changes, ['src/upload.ts', 'src/upload.test.ts'])
  assert.equal(plan.waiting, true)
})

test('wants the diff of a file shown open, once every file is read, and never that of a folded file', () => {
  const noDiff = { rows: undefined }
  const files = [file('src/upload.ts', noDiff), file('src/upload.test.ts', noDiff)]
  const reading = review().plan(pullRequest([...files, file('src/retry.ts', { changes: undefined })]), signedOut, reviewer())
  assert.deepEqual(reading.wanted.diffs, [])
  const read = review().plan(pullRequest(files), signedOut, reviewer())
  assert.deepEqual(read.wanted.diffs, ['src/upload.ts'])
})

test('wants the text of files it may ask the models about, and only when it can ask', () => {
  const noText = { text: undefined }
  const files = pullRequest([file('src/client.ts', noText), file('src/old.ts', { ...noText, status: 'renamed' })])
  assert.deepEqual(review().plan(files, signedOut, reviewer()).wanted.texts, [])
  const { models } = recording()
  assert.deepEqual(review(models).plan(files, context(), reviewer()).wanted.texts, ['src/client.ts'])
})

test('a file that could not be read is planned from its path, and the toolbar says how many there are', async () => {
  const { models, asked } = recording()
  const unreadable = { changes: [], rows: undefined, unread: true, text: '' }
  const reading = review(models)
  const plan = await settled(() =>
    reading.plan(
      pullRequest([file('src/a.ts', unreadable), file('src/b.ts', unreadable), file('src/c.ts')]),
      context({ withIntent: false }),
      reviewer(),
    ),
  )
  assert.equal(
    plan.problem,
    'Limelight could not read 2 changed files: changed parts and moved code are missing there.',
  )
  assert.deepEqual(
    plan.files.map(({ path, group, priority }) => ({ path, group, priority })),
    [
      { path: 'src/a.ts', group: 'production', priority: 'review' },
      { path: 'src/b.ts', group: 'production', priority: 'review' },
      { path: 'src/c.ts', group: 'production', priority: 'review' },
    ],
  )
  // An empty text is no file to ask about.
  assert.deepEqual(asked.filter((question) => question.startsWith('generated')), ['generated src/c.ts'])
})

test('a removed file is described as deleted, skimmed and folded, with no bars of its own', () => {
  const removed = file('src/legacy.ts', {
    status: 'removed',
    additions: 0,
    deletions: 3,
    rows: [],
  })
  const plan = review().plan(pullRequest([file('src/upload.ts'), removed]), signedOut, reviewer())
  assert.deepEqual(
    (({ status, description, priority, fold, bars }) => ({ status, description, priority, fold, bars }))(
      planned(plan, 'src/legacy.ts'),
    ),
    {
      status: 'removed',
      description: { label: 'file deleted', priority: 'skim' },
      priority: 'skim',
      fold: true,
      bars: [],
    },
  )
  assert.deepEqual(plan.linesLeft, { additions: 1, deletions: 0 })
})
