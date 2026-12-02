import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  changedRuns,
  foldSummary,
  isRunFolded,
  lineFolds,
  withContext,
  type DescribedRun,
  type DiffRow,
  type MovedLines,
} from '../src/linefolds.ts'

const context = (left: number, right: number): DiffRow => ({ left, right, changed: false })
const changed = (left: number | undefined, right: number | undefined): DiffRow => ({ left, right, changed: true })

const hunkHeader: DiffRow = { left: undefined, right: undefined, changed: false }

test('folds a run of rows that change only imports, with the blank lines that follow', () => {
  const kinds = { before: 'iixx', after: 'iii xx' }
  const rows = [context(1, 1), changed(2, 2), changed(undefined, 3), changed(undefined, 4), context(3, 5), changed(4, 6)]
  assert.deepEqual(lineFolds(rows, kinds), [
    { kind: 'imports', first: 1, rows: 3, range: { oldStart: 2, oldLength: 1, newStart: 2, newLength: 3 } },
  ])
})

test('folds the unchanged rows of a hunk whose changes are all folded, and of no other hunk', () => {
  const kinds = { before: 'iixxxx', after: 'iiixxxx' }
  const rows = [
    hunkHeader,
    context(1, 1),
    changed(2, 2),
    changed(undefined, 3),
    context(3, 4),
    hunkHeader,
    context(5, 6),
    changed(6, 7),
  ]
  assert.deepEqual(lineFolds(rows, kinds), [
    { kind: 'imports', first: 1, rows: 4, range: { oldStart: 1, oldLength: 3, newStart: 1, newLength: 4 } },
  ])
})

test('splits the unchanged rows of a hunk between its folds', () => {
  const kinds = { before: 'xixcx', after: 'xixcx' }
  const rows = [context(1, 1), changed(2, 2), context(3, 3), changed(4, 4), context(5, 5)]
  assert.deepEqual(
    lineFolds(rows, kinds).map(({ kind, first, rows: size }) => ({ kind, first, size })),
    [
      { kind: 'imports', first: 0, size: 3 },
      { kind: 'comments', first: 3, size: 2 },
    ],
  )
})

test('folds a comment change that sits between code changes, on both sides', () => {
  const kinds = { before: 'xcx', after: 'xccx' }
  const rows = [changed(1, 1), changed(2, 2), changed(undefined, 3), changed(3, 4)]
  assert.deepEqual(lineFolds(rows, kinds), [
    { kind: 'comments', first: 1, rows: 2, range: { oldStart: 2, oldLength: 1, newStart: 2, newLength: 2 } },
  ])
})

test('keeps a row that pairs a comment with code, and rows that are unchanged', () => {
  const kinds = { before: 'cc', after: 'xc' }
  assert.deepEqual(lineFolds([changed(1, 1), context(2, 2)], kinds), [])
})

test('folds imports and comments apart, and never a run of blank lines alone', () => {
  const kinds = { before: '', after: 'ic  xx' }
  const rows = [
    changed(undefined, 1),
    changed(undefined, 2),
    context(1, 3),
    changed(undefined, 4),
    context(2, 5),
    changed(undefined, 6),
  ]
  assert.deepEqual(
    lineFolds(rows, kinds).map(({ kind, first, rows: size }) => ({ kind, first, size })),
    [
      { kind: 'imports', first: 0, size: 1 },
      { kind: 'comments', first: 1, size: 1 },
    ],
  )
})

test('folds nothing in a file whose lines were not classified', () => {
  assert.deepEqual(lineFolds([changed(1, 1)], { before: '', after: '' }), [])
})

test('folds a part moved in from another file, apart from the part next to it that came from elsewhere', () => {
  const kinds = { before: 'x', after: 'xxcx xxx' }
  const moved: MovedLines[] = [
    { side: 'after', start: 2, end: 4, other: 'src/a.ts' },
    { side: 'after', start: 6, end: 7, other: 'src/b.ts' },
  ]
  const added = [2, 3, 4, 5, 6, 7].map((line) => changed(undefined, line))
  assert.deepEqual(
    lineFolds([context(1, 1), ...added, changed(undefined, 8)], kinds, moved).map(({ kind, first, rows }) => ({ kind, first, rows })),
    [
      { kind: moved[0], first: 1, rows: 4 },
      { kind: moved[1], first: 5, rows: 2 },
    ],
  )
})

test('keeps a row that pairs a moved-out line with new code', () => {
  const kinds = { before: 'xx', after: 'x' }
  const moved: MovedLines[] = [{ side: 'before', start: 1, end: 2, other: 'src/b.ts' }]
  assert.deepEqual(
    lineFolds([changed(1, 1), changed(2, undefined)], kinds, moved).map(({ kind, first, rows }) => ({ kind, first, rows })),
    [{ kind: moved[0], first: 1, rows: 1 }],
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
  const noKinds = { before: '', after: '' }
  const one = lineFolds(mixedHunk, noKinds, [imports])
  assert.deepEqual(one.map(({ kind, first, rows }) => ({ kind, first, rows })), [{ kind: imports, first: 2, rows: 1 }])
  const [first, second, third] = changedRuns(mixedHunk)
  assert.ok(first !== undefined && second !== undefined && third !== undefined)
  assert.equal(isRunFolded(first, one), true)
  assert.equal(isRunFolded(second, one), false)
  const both = lineFolds(mixedHunk, noKinds, [imports, comments])
  assert.deepEqual(both.map(({ kind, first: start, rows }) => ({ kind, start, rows })), [
    { kind: imports, start: 1, rows: 6 },
    { kind: comments, start: 7, rows: 3 },
  ])
  assert.equal(isRunFolded(third, both), false)
})

test('a file whose every run is hidden gets a summary of what hid them, and any other file none', () => {
  const imports: DescribedRun = { before: { start: 7, end: 7 }, after: { start: 7, end: 7 }, description: 'imports', reason: 'Jev 0.97' }
  const comments: DescribedRun = { before: { start: 12, end: 13 }, after: { start: 12, end: 12 }, description: 'comments only', reason: 'Jev 0.94' }
  const wiring: DescribedRun = { before: undefined, after: { start: 30, end: 30 }, description: 'imports', reason: 'Jev 0.99' }
  const noKinds = { before: '', after: '' }
  const noHunkReason = () => undefined
  const all = lineFolds(mixedHunk, noKinds, [imports, comments, wiring])
  assert.equal(foldSummary(mixedHunk, all, noHunkReason), 'imports 2 · comments only 1')
  const two = lineFolds(mixedHunk, noKinds, [imports, comments])
  assert.equal(foldSummary(mixedHunk, two, noHunkReason), undefined)
  assert.equal(
    foldSummary(mixedHunk, two, (run) => (run.first === 12 ? 'moved code' : undefined)),
    'imports 1 · comments only 1 · moved code 1',
  )
  assert.equal(foldSummary([hunkHeader, context(1, 1)], [], noHunkReason), undefined)
})
