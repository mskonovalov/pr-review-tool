import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  formatHunkRows,
  isMoveWithinHunk,
  parseHunkLabels,
  serialiseHunkLabels,
  skimLabelFor,
} from '../src/core/hunks.ts'
import { parseHunkHeader } from '../src/contract/hunk.ts'
import { parseComparison } from '../src/github/input/pagedata.ts'
import { hunkRowsSelector } from '../src/github/page/selectors.ts'

const base = 'e16ca5a'.padEnd(40, '0')
const head = 'd54aeb3'.padEnd(40, '0')

test('parses hunk headers, with lengths defaulting to one', () => {
  assert.deepEqual(parseHunkHeader('@@ -26,13 +26,7 @@ export class ViteRuntime {'), {
    oldStart: 26,
    oldLength: 13,
    newStart: 26,
    newLength: 7,
  })
  assert.deepEqual(parseHunkHeader('@@ -3 +3,2 @@'), { oldStart: 3, oldLength: 1, newStart: 3, newLength: 2 })
  assert.equal(parseHunkHeader('Expand file'), undefined)
})

test('accepts a well-formed hunk label file and rejects anything else', () => {
  const file = {
    base,
    head,
    hunks: [{ path: 'src/a.ts', hunk: '@@ -1,2 +1,2 @@', description: 'comments only', priority: 'skim', reason: 'docs' }],
  }
  assert.deepEqual(parseHunkLabels(file)?.hunks[0]?.range, { oldStart: 1, oldLength: 2, newStart: 1, newLength: 2 })
  const parsed = parseHunkLabels(file)
  assert.ok(parsed !== undefined)
  assert.deepEqual(parseHunkLabels(serialiseHunkLabels(parsed)), parsed)
  assert.equal(parseHunkLabels({ ...file, base: 'e16ca5a' }), undefined)
  assert.equal(parseHunkLabels({ ...file, head: 'd54aeb3' }), undefined)
  assert.equal(parseHunkLabels({ ...file, hunks: [{ ...file.hunks[0], hunk: 'line 3' }] }), undefined)
  assert.equal(parseHunkLabels({ ...file, hunks: [{ ...file.hunks[0], priority: 'later' }] }), undefined)
})

test('a label applies only to its comparison, path and exact range, and only when skim', () => {
  const labels = parseHunkLabels({
    base,
    head,
    hunks: [
      { path: 'src/a.ts', hunk: '@@ -1,2 +1,2 @@', description: 'comments only', priority: 'skim', reason: 'r' },
      { path: 'src/b.ts', hunk: '@@ -1,2 +1,2 @@', description: 'behaviour change', priority: 'review', reason: 'r' },
    ],
  })
  assert.ok(labels !== undefined)
  const range = { oldStart: 1, oldLength: 2, newStart: 1, newLength: 2 }
  assert.equal(skimLabelFor(labels, { base, head }, 'src/a.ts', range)?.reason, 'r')
  assert.equal(skimLabelFor(labels, { base, head: base }, 'src/a.ts', range), undefined)
  assert.equal(skimLabelFor(labels, { base: head, head }, 'src/a.ts', range), undefined)
  assert.equal(skimLabelFor(labels, { base, head }, 'src/a.ts', { ...range, newLength: 3 }), undefined)
  assert.equal(skimLabelFor(labels, { base, head }, 'src/b.ts', range), undefined)
})

test('reads the comparison endpoints from the embedded page data', () => {
  const data = { payload: { pullRequestsChangesRoute: { comparison: { fullDiff: { baseOid: base, headOid: head } } } } }
  assert.deepEqual(parseComparison(data), { base, head })
  assert.equal(parseComparison({ payload: {} }), undefined)
})

test('hides only the rows of the hunk, inside the table holding its bar', () => {
  const selector = hunkRowsSelector('diff-abc', 'tr.bar', { oldStart: 5, oldLength: 2, newStart: 7, newLength: 1 })
  assert.equal(
    selector,
    '[id="diff-abc"] table:has(tr.bar) tr:is(' +
      ':has(> td[data-diff-cell="line-number"][data-diff-side="left"][data-line-number="5"]), ' +
      ':has(> td[data-diff-cell="line-number"][data-diff-side="left"][data-line-number="6"]), ' +
      ':has(> td[data-diff-cell="line-number"][data-diff-side="right"][data-line-number="7"]))',
  )
})

test('the rows of a hunk read as a diff, each run of changes listing removed lines before added ones', () => {
  const rows = [
    { left: 'const a = 1', right: 'const a = 1' },
    { left: '-const b = 2', right: '+const b = 3' },
    { left: '-const c = 4', right: '+const c = 5' },
    { left: undefined, right: '+const d = 6' },
    { left: '', right: '' },
    { left: '-const e = 7', right: undefined },
  ]
  assert.equal(
    formatHunkRows(rows),
    [' const a = 1', '-const b = 2', '-const c = 4', '+const b = 3', '+const c = 5', '+const d = 6', ' ', '-const e = 7'].join('\n'),
  )
})

test('a hunk whose removed lines come back as added lines elsewhere in it, whatever their indentation, is a move', () => {
  const kept = { left: 'if (watch) {', right: 'if (watch) {' }
  const moved = [
    { left: '-const dirs = resolve(', right: undefined },
    { left: '-  root,', right: undefined },
    { left: '-)', right: undefined },
    { left: '-', right: undefined },
    kept,
    { left: undefined, right: '+  const dirs = resolve(' },
    { left: undefined, right: '+    root,' },
    { left: undefined, right: '+  )' },
  ]
  assert.equal(isMoveWithinHunk(moved), true)
  assert.equal(isMoveWithinHunk([...moved, { left: undefined, right: '+  log(dirs)' }]), false)
  assert.equal(isMoveWithinHunk(moved.slice(0, 5)), false)
  assert.equal(isMoveWithinHunk([{ left: '-const a = 1', right: '+  const a = 1' }]), false)
  assert.equal(isMoveWithinHunk([kept]), false)
})
