import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { readJson } from '../../src/contract/json.ts'
import type { Plan } from '../../src/contract/plan.ts'
import type { PullRequest } from '../../src/contract/pullrequest.ts'
import { groups } from '../../src/contract/vocabulary.ts'
import { nextRound, parseCase, recordedModels, settledPlan } from '../support/cases.ts'

// What holds of every plan, checked on each recorded pull request, signed in and not.

const folder = new URL('../cases/', import.meta.url)

const cases = readdirSync(folder)
  .filter((name) => name.endsWith('.json'))
  .map((name) => ({ name, ...parseCase(readJson(readFileSync(new URL(name, folder), 'utf8'))) }))

const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0)

const holds = (plan: Plan, pullRequest: PullRequest) => {
  const paths = pullRequest.files.map(({ path }) => path)
  assert.deepEqual(
    plan.files.map(({ path }) => path),
    paths,
    'the plan has every file, once, in the order of the pull request',
  )
  const sectioned = plan.sections.flatMap(({ entries }) => entries.map(({ file }) => file.path))
  assert.deepEqual(sectioned.toSorted(), paths.toSorted(), 'each file is in one section')
  assert.deepEqual(
    plan.sections.filter(({ entries }) => entries.length === 0),
    [],
    'no section is empty',
  )
  plan.sections.forEach(({ entries }) => {
    entries.forEach(({ file, fold }) => {
      assert.equal(file, plan.files.find(({ path }) => path === file.path), 'a section holds the file planned')
      assert.equal(file.fold, fold, `${file.path} is folded as its section says`)
    })
  })
  plan.files.forEach((file) => {
    assert.ok(!file.fold || file.folded, `${file.path}: a file to fold is folded`)
    assert.deepEqual(file.folded ? file.bars : [], [], `${file.path}: a folded file has no bars`)
    assert.ok(file.priority === 'review' || !file.folded || file.changes.length === 0, `${file.path}: a folded skim file lists no changes`)
  })
  assert.deepEqual(
    plan.counts,
    groups.map((group) => {
      const inGroup = plan.files.filter((file) => file.group === group)
      return { group, files: inGroup.length, folded: inGroup.filter(({ folded }) => folded).length }
    }),
    'the counts are those of the files',
  )
  const open = plan.files.filter(({ fold }) => !fold)
  assert.ok(plan.linesLeft.additions >= 0 && plan.linesLeft.deletions >= 0, 'lines left are never negative')
  assert.ok(plan.linesLeft.additions <= sum(open.map(({ additions }) => additions)), 'no more lines left than added in open files')
  assert.ok(plan.linesLeft.deletions <= sum(open.map(({ deletions }) => deletions)), 'no more lines left than deleted in open files')
  assert.ok(
    plan.files.length === 0 || plan.files.some(({ fold }) => !fold),
    'never every file folded',
  )
  assert.equal(plan.waiting, false)
  assert.deepEqual(plan.wanted, { conversation: false, changes: [], texts: [], diffs: [] }, 'a settled plan wants nothing')
}

cases.forEach(({ name, input }) => {
  const signedIn = input.models === undefined ? [] : [{ who: 'signed in', models: recordedModels(input.models) }]
  ;[...signedIn, { who: 'signed out', models: undefined }].forEach(({ who, models }) => {
    test(`the plan of ${name}, ${who}, keeps the contract`, async () => {
      const before = structuredClone(input.pullRequest)
      const plan = await settledPlan(input.pullRequest, models, nextRound)
      assert.deepEqual(input.pullRequest, before, 'the core does not change the pull request it is given')
      holds(plan, input.pullRequest)
    })
  })
})

test('the same pull request and answers make the same plan', async () => {
  const recorded = cases.filter(({ input }) => input.models !== undefined)
  assert.ok(recorded.length > 0)
  await Promise.all(
    recorded.map(async ({ input }) => {
      const answers = input.models
      if (answers === undefined) return
      const [first, second] = await Promise.all([
        settledPlan(input.pullRequest, recordedModels(answers), nextRound),
        settledPlan(input.pullRequest, recordedModels(answers), nextRound),
      ])
      assert.deepEqual(first, second)
    }),
  )
})
