import { readdir, readFile, writeFile } from 'node:fs/promises'
import { readJson } from '../src/contract/json.ts'
import { expectedOf, formatCase, nextRound, parseCase, recordedModels, settledPlan } from '../tests/support/cases.ts'

// Rewrites what each case expects with the plan the core makes of its input today, for a change of behaviour that is meant.
const folder = new URL('../tests/cases/', import.meta.url)
const names = (await readdir(folder)).filter((name) => name.endsWith('.json'))
for (const name of names) {
  const address = new URL(name, folder)
  const before = await readFile(address, 'utf8')
  const written = parseCase(readJson(before))
  const models = written.input.models === undefined ? undefined : recordedModels(written.input.models)
  const plan = await settledPlan(written.input.pullRequest, models, nextRound)
  const after = formatCase({ ...written, expected: expectedOf(plan) })
  if (after !== before) await writeFile(address, after)
  console.log(`${after === before ? 'unchanged' : 'rewritten'} ${name}`)
}
