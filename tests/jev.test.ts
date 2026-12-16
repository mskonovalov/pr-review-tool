import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { LabelledFile, ChangeItem } from '../src/contract/plan.ts'
import {
  coreRequest,
  generatedRequest,
  goalRequest,
  runRequest,
  jevAnswerKey,
  oldAnswerKeys,
  recentAnswer,
  parseCore,
  parseGenerated,
  parseGoal,
  parseRunAnswer,
} from '../src/core/models/jev.ts'
import { describedRun, goalNote, trustedFocus, type RunAnswer } from '../src/core/models/models.ts'
import { catalogue } from '../src/core/labels.ts'
import type { Description } from '../src/contract/vocabulary.ts'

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

const range = { oldStart: 1, oldLength: 4, newStart: 1, newLength: 3 }

test('Jev is asked to describe a run with the title, the file, its changes and the diff', () => {
  const request = runRequest(
    'Retry failed uploads',
    upload,
    changes.get('src/upload.ts') ?? [],
    '@@ -1,4 +1,3 @@',
    "-import fs from 'node:fs'\n import path from 'node:path'",
    [...catalogue, { label: 'logging', priority: 'skim' }],
  )
  assert.equal(
    request.state,
    [
      'Pull request title: Retry failed uploads',
      '',
      'File: src/upload.ts (production, +35 -6)',
      '  added function backoffDelay, lines 3–9',
      '',
      'Portion of the diff:',
      '@@ -1,4 +1,3 @@',
      "-import fs from 'node:fs'",
      " import path from 'node:path'",
    ].join('\n'),
  )
  const { criteria } = request.questions.description
  assert.equal(criteria.imports, 'Only import statements added, removed or reordered.')
  assert.equal(criteria.logging, 'logging')
  assert.equal(
    criteria['imports and comments'],
    'Only import statements and comments or documentation text changed; no other code.',
  )
  assert.equal('moved code' in criteria, false)
  assert.equal('file deleted' in criteria, false)
  assert.equal('file renamed' in criteria, false)
})

test("a run of changed lines is folded when Jev's descriptions that are skimmed reach 0.8 together", () => {
  const split = {
    answers: {
      description: {
        choice: 'rename or signature',
        confidence: 0.48,
        probabilities: { 'rename or signature': 0.52, wiring: 0.47, 'behaviour change': 0.01 },
      },
    },
  }
  const answer = parseRunAnswer(split, catalogue)
  assert.deepEqual(answer, { description: { label: 'rename or signature', priority: 'skim' }, skim: 0.99 })
  assert.deepEqual(describedRun(range, answer), {
    before: { start: 1, end: 4 },
    after: { start: 1, end: 3 },
    description: 'rename or signature',
    reason: 'Jev 0.99',
  })
  const added = { oldStart: 0, oldLength: 0, newStart: 7, newLength: 2 }
  assert.deepEqual(describedRun(added, answer), {
    before: undefined,
    after: { start: 7, end: 8 },
    description: 'rename or signature',
    reason: 'Jev 0.99',
  })
  const unsure: RunAnswer = { description: { label: 'wiring', priority: 'skim' }, skim: 0.6 }
  assert.equal(describedRun(range, unsure), undefined)
  const behaviour: RunAnswer = { description: { label: 'behaviour change', priority: 'review' }, skim: 0.81 }
  assert.equal(describedRun(range, behaviour), undefined)
})

test('an answer without a known description or probabilities is not used', () => {
  const answer = (choice: string) => ({ answers: { description: { choice, probabilities: { wiring: 1 } } } })
  assert.equal(parseRunAnswer(answer('chore'), catalogue), undefined)
  assert.equal(parseRunAnswer({ answers: { description: { choice: 'wiring' } } }, catalogue), undefined)
  assert.equal(parseRunAnswer({ error: { message: 'Authentication Error' } }, catalogue), undefined)
})

test('Jev is asked whether a file is generated from its path and first forty lines', () => {
  const content = Array.from({ length: 60 }, (_, index) => `line ${String(index + 1)}`).join('\n')
  const { state } = generatedRequest('gen/event.ts', content)
  assert.ok(state.startsWith('File: gen/event.ts\n\nFirst lines of the file:\nline 1\n'))
  assert.ok(state.endsWith('\nline 40'))
})

test('a file is generated when Jev gives it a probability of 0.8 or more', () => {
  const answer = (noul: number) => ({ answers: { generated: { type: 'noul', noul } } })
  assert.equal(parseGenerated(answer(0.98)), true)
  assert.equal(parseGenerated(answer(0.27)), false)
  assert.equal(parseGenerated({ error: { message: 'Authentication Error' } }), false)
})

test('Jev is asked whether a file carries the intent, from the intent and the file with its changes', () => {
  const { state } = coreRequest('Retry uploads that fail.', upload, changes.get(upload.path) ?? [])
  assert.equal(
    state,
    [
      'Pull request intent: Retry uploads that fail.',
      '',
      'File: src/upload.ts (production, +35 -6)',
      '  added function backoffDelay, lines 3–9',
    ].join('\n'),
  )
})

test('the score of a file is the probability Jev gives that it carries the intent', () => {
  const answer = (noul: number) => ({ answers: { core: { type: 'noul', noul } } })
  assert.equal(parseCore(answer(0.73)), 0.73)
  assert.equal(parseCore(answer(0.23)), 0.23)
  assert.equal(parseCore({ error: { message: 'Authentication Error' } }), undefined)
})

test('a catalogue saved without imports and comments skims such a run only when both of those descriptions are skimmed', () => {
  const answer = {
    answers: { description: { choice: 'imports and comments', probabilities: { 'imports and comments': 0.93 } } },
  }
  const saved = catalogue.filter(({ label }) => label !== 'imports and comments')
  assert.deepEqual(parseRunAnswer(answer, saved), {
    description: { label: 'imports and comments', priority: 'skim' },
    skim: 0.93,
  })
  const reviewedImports = saved.map((entry): Description =>
    entry.label === 'imports' ? { label: entry.label, priority: 'review' } : entry,
  )
  assert.equal(parseRunAnswer(answer, reviewedImports)?.description.priority, 'review')
  const withoutImports = saved.filter(({ label }) => label !== 'imports')
  assert.equal(parseRunAnswer(answer, withoutImports), undefined)
})

test('an answer is stored under a digest of its request, so the same request finds it and another does not', async () => {
  const key = await jevAnswerKey('{"state":"File: src/upload.ts"}')
  assert.match(key, /^jevAnswer:[0-9a-f]{64}$/)
  assert.equal(await jevAnswerKey('{"state":"File: src/upload.ts"}'), key)
  assert.notEqual(await jevAnswerKey('{"state":"File: src/retry.ts"}'), key)
})

test('a stored answer is recent until it is older than the age given', () => {
  const minute = 60 * 1000
  const now = 100 * minute
  assert.equal(recentAnswer({ at: now - 9 * minute, body: 'kept' }, now, 10 * minute), 'kept')
  assert.equal(recentAnswer({ at: now - 11 * minute, body: 'kept' }, now, 10 * minute), undefined)
  assert.equal(recentAnswer(undefined, now, 10 * minute), undefined)
})

test('stored answers older than fourteen days, and unreadable ones, are the ones to remove', () => {
  const day = 24 * 60 * 60 * 1000
  const now = 100 * day
  const stored = {
    'jevAnswer:fresh': { at: now - 13 * day, body: '{}' },
    'jevAnswer:old': { at: now - 15 * day, body: '{}' },
    'jevAnswer:unreadable': 'answer',
    settings: { at: 0, body: '{}' },
  }
  assert.deepEqual(oldAnswerKeys(stored, now), ['jevAnswer:old', 'jevAnswer:unreadable'])
})
