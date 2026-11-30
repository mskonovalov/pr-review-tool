import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseLineCounts } from '../src/reader.ts'
import { changesPath } from '../src/selectors.ts'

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
