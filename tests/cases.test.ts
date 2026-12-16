import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { readJson } from '../src/contract/json.ts'
import { expectedOf, nextRound, parseCase, recordedModels, settledPlan } from './support/cases.ts'

const folder = new URL('./cases/', import.meta.url)

// Each case is a pull request as the input hands it to the core, the models' answers, and the plan the core makes of them.
readdirSync(folder)
  .filter((name) => name.endsWith('.json'))
  .forEach((name) => {
    test(`plans ${name} as recorded`, async () => {
      const { input, expected } = parseCase(readJson(readFileSync(new URL(name, folder), 'utf8')))
      const models = input.models === undefined ? undefined : recordedModels(input.models)
      const plan = await settledPlan(input.pullRequest, models, nextRound)
      assert.deepEqual(expectedOf(plan), expected)
    })
  })
