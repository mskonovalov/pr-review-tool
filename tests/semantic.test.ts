import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describeChanges, isParsed } from '../src/core/semantic.ts'
import { parseSemanticChanges } from '../src/github/input/changes.ts'
import {
  diffEntryPath,
  parseCommitRange,
  parseDiffEntryRange,
  parseDiffRange,
  rawFilePath,
} from '../src/github/input/pagedata.ts'

const before = 'e16ca5a'.padEnd(40, '0')
const after = 'd54aeb3'.padEnd(40, '0')

const change = {
  changeType: 'modified',
  entityType: 'method',
  entityName: 'send',
  parentName: 'Client',
  startLine: 111,
  endLine: 143,
  filePath: 'src/client.ts',
  structuralChange: true,
}

test('reads the changes the semantic diff reports and rejects anything else', () => {
  assert.deepEqual(parseSemanticChanges({ changes: [change] }), [
    {
      path: 'src/client.ts',
      changeType: 'modified',
      entityType: 'method',
      name: 'Client.send',
      oldName: undefined,
      startLine: 111,
      endLine: 143,
      cosmetic: false,
      content: '',
    },
  ])
  assert.equal(parseSemanticChanges({ changes: [{ ...change, changeType: 'copied' }] }), undefined)
  assert.equal(parseSemanticChanges({ changes: [{ ...change, startLine: '111' }] }), undefined)
  assert.equal(parseSemanticChanges({}), undefined)
})

const described = (changes: object[]) => describeChanges(parseSemanticChanges({ changes }) ?? [])

test('describes each change with a symbol, the name, and the full detail as a title', () => {
  assert.deepEqual(described([change]), [
    { kind: 'modified', text: '~ Client.send', title: 'modified method Client.send, lines 111–143' },
  ])
  assert.deepEqual(
    described([{ ...change, changeType: 'renamed', oldEntityName: 'sendBatch', structuralChange: false }]),
    [
      {
        kind: 'renamed',
        text: '→ Client.send (was sendBatch)',
        title: 'renamed method Client.send (was sendBatch), lines 111–143',
      },
    ],
  )
  assert.deepEqual(described([{ ...change, entityType: 'test_suite', changeType: 'added' }])[0]?.title, 'added test suite Client.send, lines 111–143')
})

test('sets apart a change to comments or formatting only', () => {
  assert.deepEqual(described([{ ...change, structuralChange: false }]), [
    {
      kind: 'cosmetic',
      text: '≈ Client.send',
      title: 'modified method Client.send, lines 111–143, comments or formatting only',
    },
  ])
})

test('describes a part moved between files by the other file, in both files', () => {
  const [from, to] = parseSemanticChanges({
    changes: [
      { ...change, changeType: 'deleted', filePath: 'src/old/client.ts', beforeContent: 'send() {}' },
      { ...change, changeType: 'added', filePath: 'src/new/sender.ts', afterContent: 'send() {}' },
    ],
  }) ?? []
  assert.ok(from !== undefined && to !== undefined)
  assert.deepEqual(describeChanges([from], [{ from, to, edited: false }]), [
    {
      kind: 'moved',
      text: '⇄ Client.send (to sender.ts)',
      title: 'moved method Client.send to src/new/sender.ts, unchanged, lines 111–143',
    },
  ])
  assert.deepEqual(describeChanges([to], [{ from, to, edited: true }]), [
    {
      kind: 'moved',
      text: '⇄ Client.send (from client.ts)',
      title: 'moved method Client.send from src/old/client.ts, edited, lines 111–143',
    },
  ])
})

test('reads only files in a language the semantic diff parses, and files without an extension', () => {
  assert.deepEqual(
    ['src/a.ts', 'infra/main.tf', 'scripts/deploy', 'pnpm-lock.yaml', 'README.md', '.github/workflows/ci.yml'].filter(isParsed),
    ['src/a.ts', 'infra/main.tf', 'scripts/deploy'],
  )
})

test('names code outside any function as top-level code and leaves out files it could not parse', () => {
  const topLevel = { ...change, entityType: 'orphan', entityName: 'module-level', parentName: undefined }
  assert.deepEqual(described([topLevel]), [
    { kind: 'modified', text: '~ top-level code', title: 'modified top-level code, lines 111–143' },
  ])
  assert.deepEqual(described([{ ...change, entityType: 'chunk', entityName: 'lines 1-20' }]), [])
})

test('reads the commits of the diff shown from the embedded page data', () => {
  const data = {
    payload: {
      pullRequestsChangesRoute: {
        comparison: { fullDiff: { baseOid: 'c732677'.padEnd(40, '0'), headOid: after } },
        diffContents: [{ oldCommitOid: before, newCommitOid: after }],
      },
    },
  }
  assert.deepEqual(parseCommitRange(data), { before, after })
  assert.equal(parseCommitRange({ payload: { pullRequestsChangesRoute: { diffContents: [] } } }), undefined)
  assert.equal(parseCommitRange({ payload: {} }), undefined)
})

test('reads the commits of a view of some commits, which comes as a route of its own', () => {
  const data = { payload: { pullRequestsChangesWithRangeRoute: { diffContents: [{ oldCommitOid: before, newCommitOid: after }] } } }
  assert.deepEqual(parseCommitRange(data), { before, after })
})

test('names the commits shown as GitHub does: the head alone from the base of the pull request, both ends otherwise', () => {
  const base = 'c732677'.padEnd(40, '0')
  const middle = '9a8d1a9'.padEnd(40, '0')
  const route = (selectedRange: object | null) => ({
    comparison: { fullDiff: { baseOid: base, headOid: after }, selectedRange, viewing: 'FULL' },
  })
  assert.equal(parseDiffRange({ payload: { pullRequestsChangesRoute: route(null) } }), after)
  const ranged = (selectedRange: object) => ({ payload: { pullRequestsChangesWithRangeRoute: route(selectedRange) } })
  assert.equal(parseDiffRange(ranged({ baseOid: middle, headOid: after })), `${middle}..${after}`)
  assert.equal(parseDiffRange(ranged({ baseOid: base, headOid: middle })), middle)
  assert.equal(parseDiffRange({ payload: {} }), undefined)
})

test('reads the commits from the diff of one file when the page data holds no diffs', () => {
  assert.equal(
    diffEntryPath('/vitejs/vite/pull/24206', ['docs/a b/[id].ts'], after),
    `/vitejs/vite/pull/24206/page_data/diff_entries?paths=docs%252Fa%2520b%252F%255Bid%255D.ts&w=0&range=${after}`,
  )
  assert.equal(
    diffEntryPath('/vitejs/vite/pull/24206', ['src/a.ts', 'src/b.ts'], after),
    `/vitejs/vite/pull/24206/page_data/diff_entries?paths=src%252Fa.ts%2Csrc%252Fb.ts&w=0&range=${after}`,
  )
  assert.deepEqual(parseDiffEntryRange([{ path: 'docs/a.ts', oldCommitOid: before, newCommitOid: after }]), { before, after })
  assert.equal(parseDiffEntryRange([]), undefined)
  assert.equal(parseDiffEntryRange({ error: 'Not Found' }), undefined)
})

test('builds the address of a file at a commit', () => {
  assert.equal(
    rawFilePath('/vitejs/vite/pull/24206', before, 'docs/a b/[id]#1.ts'),
    `/vitejs/vite/raw/${before}/docs/a%20b/%5Bid%5D%231.ts`,
  )
})
