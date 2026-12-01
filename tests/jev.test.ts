import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { LabelledFile } from '../src/focus.ts'
import { goalNote, goalRequest, parseGoal, trustedFocus } from '../src/jev.ts'
import type { ChangeItem } from '../src/semantic.ts'

const guide: LabelledFile = {
  path: 'docs/guide.md',
  group: 'docs',
  description: undefined,
  priority: 'skim',
  additions: 12,
  deletions: 4,
}

const upload: LabelledFile = {
  path: 'src/upload.ts',
  group: 'production',
  description: undefined,
  priority: 'review',
  additions: 35,
  deletions: 6,
}

const files = [guide, upload]

const changes = new Map<string, ChangeItem[]>([
  ['src/upload.ts', [{ kind: 'added', text: '+ backoffDelay', title: 'added function backoffDelay, lines 3–9' }]],
])

test('Jev is asked for the goal with the title, the description and every file with its changes', () => {
  const request = goalRequest('Retry failed uploads', 'Uploads failed on one error.', files, changes)
  assert.equal(
    request.state,
    [
      'Pull request title: Retry failed uploads',
      '',
      'Description:',
      'Uploads failed on one error.',
      '',
      'Changed files:',
      'docs/guide.md (docs, +12 -4)',
      'src/upload.ts (production, +35 -6)',
      '  added function backoffDelay, lines 3–9',
    ].join('\n'),
  )
  assert.deepEqual(Object.keys(request.questions.goal.criteria), ['feature/fix', 'refactor', 'docs', 'tests'])
})

test('a long description and a long list of changes are cut to what Jev can read', () => {
  const request = goalRequest('Title', 'd'.repeat(10_000), files, new Map())
  assert.equal(request.state.match(/d+/g)?.find((run) => run.length > 100)?.length, 4_000)
  const many = Array.from({ length: 2_000 }, (_, index) => ({ ...upload, path: `src/file-${String(index)}.ts` }))
  assert.equal(goalRequest('Title', '', many, new Map()).state.length, 40_000)
})

test("reads Jev's choice of goal and its confidence, and nothing else", () => {
  const answer = { answers: { goal: { type: 'choice', choice: 'feature/fix', confidence: 0.97 } } }
  assert.deepEqual(parseGoal(answer), { focus: 'feature/fix', confidence: 0.97 })
  assert.equal(parseGoal({ answers: { goal: { type: 'choice', choice: 'chore', confidence: 0.97 } } }), undefined)
  assert.equal(parseGoal({ error: { message: 'Authentication Error' } }), undefined)
})

test('a goal Jev is unsure of is shown and not used', () => {
  assert.equal(trustedFocus({ focus: 'docs', confidence: 0.93 }), 'docs')
  assert.equal(goalNote({ focus: 'docs', confidence: 0.93 }), 'Jev: docs 0.93')
  assert.equal(trustedFocus({ focus: 'docs', confidence: 0.41 }), undefined)
  assert.equal(goalNote({ focus: 'docs', confidence: 0.41 }), 'Jev: unsure (docs 0.41)')
})
