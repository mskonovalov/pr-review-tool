import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lineFolds, type DiffRow } from '../src/linefolds.ts'

const context = (left: number, right: number): DiffRow => ({ left, right, changed: false })
const changed = (left: number | undefined, right: number | undefined): DiffRow => ({ left, right, changed: true })

test('folds a run of rows that change only imports, with the blank lines that follow', () => {
  const kinds = { before: 'iix', after: 'iii x' }
  const rows = [context(1, 1), changed(2, 2), changed(undefined, 3), changed(undefined, 4), context(3, 5)]
  assert.deepEqual(lineFolds(rows, kinds), [
    { kind: 'imports', first: 1, rows: 3, range: { oldStart: 2, oldLength: 1, newStart: 2, newLength: 3 } },
  ])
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
  const kinds = { before: '', after: 'ic  x' }
  const rows = [changed(undefined, 1), changed(undefined, 2), context(1, 3), changed(undefined, 4), context(2, 5)]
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
