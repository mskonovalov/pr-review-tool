import assert from 'node:assert/strict'
import { test } from 'node:test'
import { copiedRows, parseDiffEntries, type DiffLine } from '../src/github/input/copied.ts'
import { isMoveWithinHunk } from '../src/core/hunks.ts'
import { changedRuns, withContext, type DescribedRun } from '../src/core/linefolds.ts'
import { hiddenInRows, hunksOf, rowsDiff, rowsOf, type Row } from '../src/core/rows.ts'

const line = (type: DiffLine['type'], text: string, left: number | undefined, right: number): DiffLine => ({
  type,
  text,
  left,
  right,
})

const rowsFrom = (lines: DiffLine[]) => rowsOf(copiedRows(lines))

const edited = [
  line('HUNK', '@@ -1,5 +1,6 @@ export const load = () => {', 0, 0),
  line('CONTEXT', ' const x = 1', 1, 1),
  line('DELETION', "-import a from 'a'", 2, 1),
  line('DELETION', "-import b from 'b'", 3, 1),
  line('ADDITION', "+import a from './a'", 3, 2),
  line('CONTEXT', ' ', 4, 3),
  line('ADDITION', '+', 4, 4),
  line('ADDITION', '+const y = 2', 4, 5),
  line('CONTEXT', ' done()', 5, 6),
]

test('lays the lines of a diff out in the rows of the split view', () => {
  assert.deepEqual(
    rowsFrom(edited).map(({ left, right, changed, blank, header }) => ({ left, right, changed, blank, header })),
    [
      { left: undefined, right: undefined, changed: false, blank: false, header: '@@ -1,5 +1,6 @@ export const load = () => {' },
      { left: 1, right: 1, changed: false, blank: false, header: undefined },
      { left: 2, right: 2, changed: true, blank: false, header: undefined },
      { left: 3, right: undefined, changed: true, blank: false, header: undefined },
      { left: 4, right: 3, changed: false, blank: true, header: undefined },
      { left: undefined, right: 4, changed: true, blank: true, header: undefined },
      { left: undefined, right: 5, changed: true, blank: false, header: undefined },
      { left: 5, right: 6, changed: false, blank: false, header: undefined },
    ],
  )
})

test('pairs the removed and added lines of each change of a run that has several', () => {
  const rows = rowsFrom([
    line('DELETION', '-a', 1, 0),
    line('ADDITION', '+b', 1, 1),
    line('DELETION', '-c', 2, 1),
    line('DELETION', '-d', 3, 1),
    line('ADDITION', '+e', 3, 2),
  ])
  assert.deepEqual(
    rows.map(({ left, right, texts }) => ({ left, right, texts })),
    [
      { left: 1, right: 1, texts: { left: '-a', right: '+b' } },
      { left: 2, right: 2, texts: { left: '-c', right: '+e' } },
      { left: 3, right: undefined, texts: { left: '-d', right: undefined } },
    ],
  )
})

test('finds the same runs, and words them as a diff, as from the rows of the page', () => {
  const rows = rowsFrom(edited)
  const runs = changedRuns(rows)
  assert.deepEqual(
    runs.map(({ range }) => range),
    [
      { oldStart: 2, oldLength: 2, newStart: 2, newLength: 1 },
      { oldStart: 0, oldLength: 0, newStart: 4, newLength: 2 },
    ],
  )
  const [first] = runs
  assert.ok(first !== undefined)
  const context = withContext(rows, first)
  assert.deepEqual(rowsDiff(rows, context.first, context.last), {
    header: '@@ -1,5 +1,6 @@ export const load = () => {',
    diff: [' const x = 1', "-import a from 'a'", "-import b from 'b'", "+import a from './a'", ' ', '+', '+const y = 2'].join(
      '\n',
    ),
  })
})

test('sees a hunk that only moves lines within itself', () => {
  const moved = rowsFrom([
    line('HUNK', '@@ -1,2 +1,2 @@', 0, 0),
    line('DELETION', '-const a = 1', 1, 0),
    line('CONTEXT', ' const b = 2', 2, 1),
    line('ADDITION', '+const a = 1', 2, 2),
  ])
  const movesWithin = (rows: Row[]) => hunksOf(rows).map(({ lines }) => isMoveWithinHunk(lines.map(({ texts }) => texts)))
  assert.deepEqual(movesWithin(moved), [true])
  assert.deepEqual(movesWithin(rowsFrom(edited)), [false])
})

test('reads the diffs of the files whose lines were sent and are all of a known kind', () => {
  const sent = { type: 'ADDITION', text: '+a', left: 0, right: 1 }
  const entries = [
    { path: 'src/a.ts', diffLines: [sent] },
    { path: 'pnpm-lock.yaml', diffLines: [] },
    { path: 'src/odd.ts', diffLines: [sent, { type: 'INJECTED_CONTEXT', text: ' b', left: 1, right: 2 }] },
  ]
  assert.deepEqual([...parseDiffEntries(entries)], [['src/a.ts', [sent]]])
  assert.deepEqual([...parseDiffEntries(undefined)], [])
})

test('reads an added file, whose lines have no number on the left', () => {
  const entries = [
    {
      path: 'src/new.ts',
      diffLines: [
        { type: 'HUNK', text: '@@ -0,0 +1,2 @@', left: null, right: 0 },
        { type: 'ADDITION', text: '+const a = 1', left: null, right: 1 },
        { type: 'ADDITION', text: '+const b = 2', left: null, right: 2 },
      ],
    },
  ]
  const rows = rowsFrom(parseDiffEntries(entries).get('src/new.ts') ?? [])
  assert.deepEqual(
    changedRuns(rows).map(({ range }) => range),
    [{ oldStart: 0, oldLength: 0, newStart: 1, newLength: 2 }],
  )
})

const imports: DescribedRun = {
  before: { start: 2, end: 3 },
  after: { start: 2, end: 2 },
  description: 'imports',
  reason: 'Jev 0.95',
}

const comments: DescribedRun = {
  before: undefined,
  after: { start: 4, end: 5 },
  description: 'comments only',
  reason: 'Jev 0.91',
}

test('counts the lines Files changed hides in a file, and sums the file up only when that is every change', () => {
  const rows = rowsFrom(edited)
  const none = () => undefined
  assert.deepEqual(hiddenInRows(rows, [imports], none), { lines: { additions: 1, deletions: 2 }, summary: undefined })
  assert.deepEqual(hiddenInRows(rows, [imports, comments], none), {
    lines: { additions: 3, deletions: 2 },
    summary: 'imports 1 · comments only 1',
  })
  assert.deepEqual(hiddenInRows(rows, [], none), { lines: { additions: 0, deletions: 0 }, summary: undefined })
})

test('hides the lines of a hunk that is skimmed whole and sums the file up by its description', () => {
  const moved = rowsFrom([
    line('HUNK', '@@ -1,2 +1,2 @@', 0, 0),
    line('DELETION', '-const a = 1', 1, 0),
    line('CONTEXT', ' const b = 2', 2, 1),
    line('ADDITION', '+const a = 1', 2, 2),
  ])
  assert.deepEqual(hiddenInRows(moved, [], () => 'moved code'), {
    lines: { additions: 1, deletions: 1 },
    summary: 'moved code 2',
  })
  assert.deepEqual(hiddenInRows(moved, [], () => undefined), { lines: { additions: 0, deletions: 0 }, summary: undefined })
})
