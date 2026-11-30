import assert from 'node:assert/strict'
import { test } from 'node:test'
import { movedLines, pairMoves } from '../src/moves.ts'
import type { ChangeType, SemanticChange } from '../src/semantic.ts'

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
