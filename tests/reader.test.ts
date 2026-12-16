import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseFileList } from '../src/github/input/reader.ts'
import { parseLineCounts } from '../src/github/page/dom.ts'
import { changesPath } from '../src/github/page/selectors.ts'

test('parses plural and singular line counts', () => {
  assert.deepEqual(parseLineCounts('Lines changed: 46 additions & 3 deletions'), { additions: 46, deletions: 3 })
  assert.deepEqual(parseLineCounts('Lines changed: 1 addition & 1 deletion'), { additions: 1, deletions: 1 })
})

test('parses counts with thousands separators', () => {
  assert.deepEqual(parseLineCounts('Lines changed: 1,234 additions & 0 deletions'), { additions: 1234, deletions: 0 })
})

test('rejects malformed line counts', () => {
  assert.equal(parseLineCounts('Lines changed: many additions'), undefined)
})

test('matches only the Files changed route', () => {
  assert.equal(changesPath.test('/vitejs/vite/pull/24206/changes'), true)
  assert.equal(changesPath.test('/vitejs/vite/pull/24206/changes/abc123..def456'), true)
  assert.equal(changesPath.test('/vitejs/vite/pull/24206/files'), false)
  assert.equal(changesPath.test('/vitejs/vite/pull/24206'), false)
  assert.equal(changesPath.test('/vitejs/vite/pull/24206/changesets'), false)
})

const summary = (path: string, changeType: string, linesAdded: number, linesDeleted: number) => ({
  path,
  changeType,
  linesAdded,
  linesDeleted,
})

const pageData = (route: object) => ({ payload: { pullRequestsChangesRoute: route } })

test('reads every changed file from the embedded page data, in page order', () => {
  const diffSummaries = [
    summary('src/new.ts', 'ADDED', 12, 0),
    summary('src/a.ts', 'MODIFIED', 3, 1),
    summary('src/moved.ts', 'RENAMED', 0, 0),
    summary('src/old.ts', 'REMOVED', 0, 40),
  ]
  assert.deepEqual(parseFileList(pageData({ diffSummaries })), [
    { path: 'src/new.ts', status: 'added', additions: 12, deletions: 0 },
    { path: 'src/a.ts', status: 'modified', additions: 3, deletions: 1 },
    { path: 'src/moved.ts', status: 'renamed', additions: 0, deletions: 0 },
    { path: 'src/old.ts', status: 'removed', additions: 0, deletions: 40 },
  ])
})

test('reads no file list when a file is of an unknown kind, the list is virtualized or the data is not of that page', () => {
  const known = summary('src/a.ts', 'MODIFIED', 3, 1)
  assert.equal(parseFileList(pageData({ diffSummaries: [known, summary('src/b.ts', 'COPIED', 1, 0)] })), undefined)
  assert.equal(parseFileList(pageData({ diffSummaries: [known], virtualizeDiffEntries: true })), undefined)
  assert.equal(parseFileList({ payload: {} }), undefined)
})

test('reads the files of a view of some commits, which comes as a route of its own', () => {
  const data = { payload: { pullRequestsChangesWithRangeRoute: { diffSummaries: [summary('src/a.ts', 'MODIFIED', 3, 1)] } } }
  assert.deepEqual(parseFileList(data), [{ path: 'src/a.ts', status: 'modified', additions: 3, deletions: 1 }])
})
