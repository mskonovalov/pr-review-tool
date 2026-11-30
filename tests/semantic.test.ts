import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describeChanges, parseCommitRange, parseSemanticChanges, rawFilePath } from '../src/semantic.ts'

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

test('builds the address of a file at a commit', () => {
  assert.equal(
    rawFilePath('/vitejs/vite/pull/24206', before, 'docs/a b/[id]#1.ts'),
    `/vitejs/vite/raw/${before}/docs/a%20b/%5Bid%5D%231.ts`,
  )
})
