import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deletedBodies, movedLines, pairMoves } from '../src/core/moves.ts'
import type { ChangeType, SemanticChange } from '../src/contract/pullrequest.ts'

const part = (path: string, changeType: ChangeType, name: string, content: string): SemanticChange => ({
  path,
  changeType,
  entityType: 'function',
  name,
  oldName: undefined,
  startLine: 10,
  endLine: 13,
  cosmetic: false,
  content,
})

const body = 'const send = () => {\n  const batch = take()\n  post(batch)\n}'

test('pairs a part deleted in one file with the same text added in another', () => {
  const from = part('src/a.ts', 'deleted', 'send', body)
  const to = part('src/b.ts', 'added', 'send', body)
  assert.deepEqual(pairMoves([from, to, part('src/b.ts', 'added', 'other', 'const other = 1')]), [
    { from, to, edited: false },
  ])
})

test('pairs a part of the same name that kept most of its lines as moved and edited', () => {
  const from = part('src/a.ts', 'deleted', 'send', body)
  const to = part('src/b.ts', 'added', 'send', body.replace('post(batch)', 'await post(batch)\n  log(batch)'))
  assert.deepEqual(pairMoves([from, to]), [{ from, to, edited: true }])
})

test('leaves apart parts that share only a name, a file, or neither name nor text', () => {
  const props = part('src/a.tsx', 'deleted', 'Props', 'type Props = {\n  title: string\n}')
  assert.deepEqual(
    pairMoves([
      props,
      part('src/b.tsx', 'added', 'Props', 'type Props = {\n  items: Item[]\n  onPick: (item: Item) => void\n}'),
      part('src/c.ts', 'deleted', 'send', body),
      part('src/c.ts', 'added', 'send', body),
      part('src/d.ts', 'added', 'deliver', body.replaceAll('batch', 'parcel')),
    ]),
    [],
  )
})

test('pairs a deleted part once, and never top-level code', () => {
  const from = part('src/a.ts', 'deleted', 'send', body)
  const to = part('src/b.ts', 'added', 'send', body)
  const topLevel = { entityType: 'orphan', name: 'module-level', content: '// note' }
  assert.deepEqual(
    pairMoves([
      from,
      to,
      part('src/c.ts', 'added', 'send', body),
      { ...part('src/a.ts', 'deleted', '', ''), ...topLevel },
      { ...part('src/b.ts', 'added', '', ''), ...topLevel },
    ]),
    [{ from, to, edited: false }],
  )
})

test('gives the lines of an unchanged move on each side, and none for an edited one', () => {
  const from = part('src/a.ts', 'deleted', 'send', body)
  const to = { ...part('src/b.ts', 'added', 'send', body), startLine: 40, endLine: 43 }
  assert.deepEqual(movedLines([{ from, to, edited: false }], 'src/a.ts'), [
    { side: 'before', start: 10, end: 13, other: 'src/b.ts' },
  ])
  assert.deepEqual(movedLines([{ from, to, edited: false }], 'src/b.ts'), [
    { side: 'after', start: 40, end: 43, other: 'src/a.ts' },
  ])
  assert.deepEqual(movedLines([{ from, to, edited: true }], 'src/b.ts'), [])
})

test('the body of a deleted part is the lines between its signature and its closing line', () => {
  const deleted = part('src/a.ts', 'deleted', 'send', body)
  assert.deepEqual(deletedBodies([deleted], []), [{ side: 'before', start: 11, end: 12, deleted: 'send' }])
  const manyParameters = { ...deleted, endLine: 15, content: 'function send(\n  first,\n) {\n  take()\n  post()\n}\n' }
  assert.deepEqual(deletedBodies([manyParameters], []), [{ side: 'before', start: 13, end: 14, deleted: 'send' }])
  const python = { ...deleted, endLine: 12, content: 'def send():\n    take()\n    post()' }
  assert.deepEqual(deletedBodies([python], []), [{ side: 'before', start: 11, end: 12, deleted: 'send' }])
})

test('a part has no body to fold when it is short, moved unchanged, not deleted, or not the lines it claims', () => {
  const deleted = part('src/a.ts', 'deleted', 'send', body)
  const to = part('src/b.ts', 'added', 'send', body)
  assert.deepEqual(deletedBodies([{ ...deleted, endLine: 12, content: 'const send = () => {\n  post()\n}' }], []), [])
  assert.deepEqual(deletedBodies([deleted, to], [{ from: deleted, to, edited: false }]), [])
  assert.equal(deletedBodies([deleted, to], [{ from: deleted, to, edited: true }]).length, 1)
  assert.deepEqual(deletedBodies([to], []), [])
  assert.deepEqual(deletedBodies([{ ...deleted, endLine: 20 }], []), [])
})
