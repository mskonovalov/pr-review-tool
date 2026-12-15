import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  changedRuns,
  foldSummary,
  hiddenLines,
  isRunFolded,
  lineFolds,
  sumLines,
  withContext,
  type DescribedRun,
  type DiffRow,
  type MovedLines,
} from '../src/linefolds.ts'

const context = (left: number, right: number): DiffRow => ({ left, right, changed: false, blank: false })
const changed = (left: number | undefined, right: number | undefined): DiffRow => ({ left, right, changed: true, blank: false })
const blank = (left: number | undefined, right: number | undefined): DiffRow => ({ left, right, changed: true, blank: true })

const hunkHeader: DiffRow = { left: undefined, right: undefined, changed: false, blank: false }

test('blank changed rows fold with the part before them, and never alone', () => {
  const moved: MovedLines[] = [{ side: 'after', start: 1, end: 1, other: 'src/a.ts' }]
  const rows = [
    changed(undefined, 1),
    blank(undefined, 2),
    context(1, 3),
    blank(undefined, 4),
    context(2, 5),
    changed(undefined, 6),
  ]
  assert.deepEqual(
    lineFolds(rows, moved).map(({ part, first, rows: size }) => ({ part, first, size })),
    [{ part: moved[0], first: 0, size: 2 }],
  )
  assert.deepEqual(lineFolds(rows, []), [])
})

test('folds a part moved in from another file, apart from the part next to it that came from elsewhere', () => {
  const moved: MovedLines[] = [
    { side: 'after', start: 2, end: 4, other: 'src/a.ts' },
    { side: 'after', start: 6, end: 7, other: 'src/b.ts' },
  ]
  const added = [2, 3, 4, 5, 6, 7].map((line) => (line === 5 ? blank(undefined, line) : changed(undefined, line)))
  assert.deepEqual(
    lineFolds([context(1, 1), ...added, changed(undefined, 8)], moved).map(({ part, first, rows }) => ({ part, first, rows })),
    [
      { part: moved[0], first: 1, rows: 4 },
      { part: moved[1], first: 5, rows: 2 },
    ],
  )
})

test('keeps a row that pairs a moved-out line with new code', () => {
  const moved: MovedLines[] = [{ side: 'before', start: 1, end: 2, other: 'src/b.ts' }]
  assert.deepEqual(
    lineFolds([changed(1, 1), changed(2, undefined)], moved).map(({ part, first, rows }) => ({ part, first, rows })),
    [{ part: moved[0], first: 1, rows: 1 }],
  )
})

const mixedHunk = [
  hunkHeader,
  context(6, 6),
  changed(7, 7),
  context(8, 8),
  context(9, 9),
  context(10, 10),
  context(11, 11),
  changed(12, 12),
  changed(13, undefined),
  context(14, 13),
  hunkHeader,
  context(30, 29),
  changed(undefined, 30),
]

test('each run of changed rows is one diff, with up to three unchanged rows of its hunk around it', () => {
  const runs = changedRuns(mixedHunk)
  assert.deepEqual(runs, [
    { first: 2, last: 2, range: { oldStart: 7, oldLength: 1, newStart: 7, newLength: 1 } },
    { first: 7, last: 8, range: { oldStart: 12, oldLength: 2, newStart: 12, newLength: 1 } },
    { first: 12, last: 12, range: { oldStart: 0, oldLength: 0, newStart: 30, newLength: 1 } },
  ])
  assert.deepEqual(runs.map((run) => withContext(mixedHunk, run)), [
    { first: 1, last: 5 },
    { first: 4, last: 9 },
    { first: 11, last: 12 },
  ])
})

test('a run Jev described folds behind its own bar, and a hunk of such runs hides its unchanged rows too', () => {
  const imports: DescribedRun = { before: { start: 7, end: 7 }, after: { start: 7, end: 7 }, description: 'imports', reason: 'Jev 0.97' }
  const comments: DescribedRun = { before: { start: 12, end: 13 }, after: { start: 12, end: 12 }, description: 'comments only', reason: 'Jev 0.94' }
  const one = lineFolds(mixedHunk, [imports])
  assert.deepEqual(one.map(({ part, first, rows }) => ({ part, first, rows })), [{ part: imports, first: 2, rows: 1 }])
  const [first, second, third] = changedRuns(mixedHunk)
  assert.ok(first !== undefined && second !== undefined && third !== undefined)
  assert.equal(isRunFolded(first, one), true)
  assert.equal(isRunFolded(second, one), false)
  const both = lineFolds(mixedHunk, [imports, comments])
  assert.deepEqual(both.map(({ part, first: start, rows }) => ({ part, start, rows })), [
    { part: imports, start: 1, rows: 6 },
    { part: comments, start: 7, rows: 3 },
  ])
  assert.equal(isRunFolded(third, both), false)
})

test('a file whose every run is hidden gets a summary of what hid them, and any other file none', () => {
  const imports: DescribedRun = { before: { start: 7, end: 7 }, after: { start: 7, end: 7 }, description: 'imports', reason: 'Jev 0.97' }
  const comments: DescribedRun = { before: { start: 12, end: 13 }, after: { start: 12, end: 12 }, description: 'comments only', reason: 'Jev 0.94' }
  const wiring: DescribedRun = { before: undefined, after: { start: 30, end: 30 }, description: 'imports', reason: 'Jev 0.99' }
  const noHunkReason = () => undefined
  const all = lineFolds(mixedHunk, [imports, comments, wiring])
  assert.equal(foldSummary(mixedHunk, all, noHunkReason), 'imports 2 · comments only 1')
  const two = lineFolds(mixedHunk, [imports, comments])
  assert.equal(foldSummary(mixedHunk, two, noHunkReason), undefined)
  assert.equal(
    foldSummary(mixedHunk, two, (run) => (run.first === 12 ? 'moved code' : undefined)),
    'imports 1 · comments only 1 · moved code 1',
  )
  assert.equal(foldSummary([hunkHeader, context(1, 1)], [], noHunkReason), undefined)
})

test('counts the added and deleted lines behind bars and in skimmed hunks, a row changed on both sides as one of each', () => {
  const moved: MovedLines[] = [{ side: 'after', start: 2, end: 3, other: 'src/a.ts' }]
  const rows = [
    hunkHeader,
    context(1, 1),
    changed(undefined, 2),
    changed(undefined, 3),
    changed(2, 4),
    changed(3, undefined),
    hunkHeader,
    changed(10, 11),
    context(11, 12),
  ]
  const folds = lineFolds(rows, moved)
  assert.deepEqual(hiddenLines(rows, folds, () => false), { additions: 2, deletions: 0 })
  assert.deepEqual(hiddenLines(rows, folds, (row) => rows.indexOf(row) > 6), { additions: 3, deletions: 1 })
  assert.deepEqual(hiddenLines(rows, [], () => false), { additions: 0, deletions: 0 })
})

test('adds line counts up', () => {
  const counts = [
    { additions: 3, deletions: 1 },
    { additions: 10, deletions: 0 },
  ]
  assert.deepEqual(sumLines(counts), { additions: 13, deletions: 1 })
  assert.deepEqual(sumLines([]), { additions: 0, deletions: 0 })
})

test('a file summed up names what its renames rename, and counts the runs that say the same', () => {
  const renamed = (line: number, detail?: string): DescribedRun => ({
    before: { start: line, end: line },
    after: { start: line, end: line },
    description: 'rename or signature',
    ...(detail === undefined ? {} : { detail }),
    reason: 'Jev 0.95',
  })
  const rows = [hunkHeader, changed(1, 1), context(2, 2), changed(3, 3), context(4, 4), changed(5, 5)]
  const parts = [renamed(1, 'rename destroy → close'), renamed(3, 'rename destroy → close'), renamed(5)]
  assert.equal(
    foldSummary(rows, lineFolds(rows, parts), () => undefined),
    'rename destroy → close 2 · rename or signature 1',
  )
})
