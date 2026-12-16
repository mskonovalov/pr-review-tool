import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { isRecord, readJson } from '../src/contract/json.ts'
import type { Plan } from '../src/contract/plan.ts'
import type { FileStatus, ListedFile, PullRequest, SemanticChange } from '../src/contract/pullrequest.ts'
import { gatewayModels, type Gateway } from '../src/core/models/gateway.ts'
import type { Models } from '../src/core/models/models.ts'
import { isParsed } from '../src/core/semantic.ts'
import { parseSemanticChanges } from '../src/github/input/changes.ts'
import { copiedRows, type DiffLine } from '../src/github/input/copied.ts'
import { expectedOf, formatCase, runKey, settledPlan, type Answers } from '../tests/support/cases.ts'

const usage = `usage: npm run case:capture -- <owner/repo> <number> <name> [--models]

Writes tests/cases/<name>.json: the pull request as the input would hand it to the core, and the plan the core makes of it.
With --models the models are asked and their answers kept in the case; that needs LIMELIGHT_GATEWAY (the gateway's URL),
LIMELIGHT_GATEWAY_TOKEN (a key for it) and LIMELIGHT_MODEL (the chat model that says the intent).`

const [repository = '', number = '', name = '', ...flags] = process.argv.slice(2)
if (name === '') {
  console.error(usage)
  process.exit(1)
}

const gh = (...args: string[]) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 })

// The semantic diff loads its WebAssembly file with fetch, which Node has for the web only.
const webFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const address = input instanceof Request ? input.url : String(input)
  return address.startsWith('file:')
    ? new Response(await readFile(fileURLToPath(address)), { headers: { 'content-type': 'application/wasm' } })
    : webFetch(input, init)
}
const { $init, diff } = await import('../sem-diff/out/sem_diff.js')
await $init

const text = (value: unknown) => (typeof value === 'string' ? value : '')

const pull = readJson(gh('api', `repos/${repository}/pulls/${number}`))
if (!isRecord(pull) || !isRecord(pull.base) || !isRecord(pull.head)) throw new Error('the pull request could not be read')
const head = text(pull.head.sha)
const compared = readJson(gh('api', `repos/${repository}/compare/${text(pull.base.sha)}...${head}`))
const base = isRecord(compared) && isRecord(compared.merge_base_commit) ? text(compared.merge_base_commit.sha) : ''
if (head === '' || base === '') throw new Error('the commits of the pull request could not be read')

const statuses: Record<string, FileStatus> = { added: 'added', removed: 'removed', renamed: 'renamed' }

// The lines of a patch, numbered as GitHub numbers them in the diffs it sends its own page.
const diffLines = (patch: string): DiffLine[] => {
  const at = { left: 0, right: 0 }
  return patch.split('\n').flatMap((line): DiffLine[] => {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line)
    if (hunk !== null) {
      at.left = Number(hunk[1])
      at.right = Number(hunk[2])
      return [{ type: 'HUNK', text: line, left: undefined, right: undefined }]
    }
    if (line.startsWith('\\')) return []
    const left = at.left
    const right = at.right
    if (line.startsWith('-')) {
      at.left += 1
      return [{ type: 'DELETION', text: line, left, right: undefined }]
    }
    if (line.startsWith('+')) {
      at.right += 1
      return [{ type: 'ADDITION', text: line, left: undefined, right }]
    }
    at.left += 1
    at.right += 1
    return [{ type: 'CONTEXT', text: line, left, right }]
  })
}

const pages = readJson(gh('api', '--paginate', '--slurp', `repos/${repository}/pulls/${number}/files`))
const listed = (Array.isArray(pages) ? pages.flat() : []).flatMap((file: unknown) =>
  isRecord(file) && typeof file.filename === 'string' && typeof file.additions === 'number' && typeof file.deletions === 'number'
    ? [
        {
          path: file.filename,
          status: statuses[text(file.status)] ?? 'modified',
          additions: file.additions,
          deletions: file.deletions,
          patch: typeof file.patch === 'string' ? file.patch : undefined,
        },
      ]
    : [],
)

const fileAt = (commit: string, path: string) => {
  try {
    return gh('api', '-H', 'Accept: application/vnd.github.raw', `repos/${repository}/contents/${encodeURI(path)}?ref=${commit}`)
  } catch {
    return undefined
  }
}

const versionsOf = ({ path, status }: ListedFile) => {
  const before = status === 'added' ? undefined : fileAt(base, path)
  const after = status === 'removed' ? undefined : fileAt(head, path)
  const unread = (status !== 'added' && before === undefined) || (status !== 'removed' && after === undefined)
  return unread ? [] : [{ path, ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) }]
}

const parsed = listed.filter(({ path }) => isParsed(path))
const versions = parsed.filter(({ status }) => status !== 'renamed').flatMap(versionsOf)
const changes: SemanticChange[] = versions.length === 0 ? [] : (parseSemanticChanges(readJson(diff(versions))) ?? [])

const pullRequest: PullRequest = {
  title: text(pull.title),
  conversation: { description: text(pull.body), branch: text(pull.head.ref) },
  commits: 'read',
  files: listed.map(({ path, status, additions, deletions, patch }) => ({
    path,
    status,
    additions,
    deletions,
    rows: patch === undefined ? undefined : copiedRows(diffLines(patch)),
    changes: isParsed(path) ? changes.filter((change) => change.path === path) : undefined,
    unread: isParsed(path) && status !== 'renamed' && versions.every((version) => version.path !== path),
    text: undefined,
  })),
}

// As much of a file as a model is given of it.
const headOf = (content: string) => content.split('\n').slice(0, 40).join('\n').slice(0, 4_000)

const read = async (plan: Plan) => {
  pullRequest.files
    .filter(({ path }) => plan.wanted.texts.includes(path))
    .forEach((file) => {
      file.text = headOf(fileAt(file.status === 'removed' ? base : head, file.path) ?? '')
    })
  await new Promise((resolve) => setTimeout(resolve, 100))
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

const recording = (models: Models, answers: Answers): Models => ({
  intent: async (...asked) => {
    try {
      answers.intent = await models.intent(...asked)
      return answers.intent
    } catch (error) {
      answers.intent = { failed: reasonOf(error) }
      throw error
    }
  },
  goal: async (...asked) => {
    try {
      answers.goal = await models.goal(...asked)
      return answers.goal
    } catch (error) {
      answers.goal = { failed: reasonOf(error) }
      throw error
    }
  },
  core: async (intent, file, described) => {
    const score = await models.core(intent, file, described)
    answers.core[file.path] = score ?? null
    return score
  },
  run: async (title, file, described, header, lines, catalogue) => {
    const answer = await models.run(title, file, described, header, lines, catalogue)
    answers.runs[runKey(file.path, header, lines)] = answer ?? null
    return answer
  },
  generated: async (path, content) => {
    const generated = await models.generated(path, content)
    answers.generated[path] = generated
    return generated
  },
})

const gatewayOf = (url: string, token: string): Gateway => async ({ path, method, body }) => {
  const response = await webFetch(`${url.replace(/\/+$/, '')}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body }),
  })
  return { status: response.status, body: await response.text() }
}

const askedModels = (answers: Answers) => {
  const { LIMELIGHT_GATEWAY: url = '', LIMELIGHT_GATEWAY_TOKEN: token = '', LIMELIGHT_MODEL: model = '' } = process.env
  if (url === '' || token === '' || model === '') throw new Error(usage)
  const kept = new Map<string, string>()
  const store = {
    load: (key: string) => Promise.resolve(kept.get(key)),
    loadRecent: () => Promise.resolve(undefined),
    save: (key: string, body: string) => {
      kept.set(key, body)
      return Promise.resolve()
    },
  }
  return recording(
    gatewayModels(gatewayOf(url, token), store, () => Promise.resolve(model)),
    answers,
  )
}

const answers: Answers = { intent: { failed: 'not asked' }, goal: { failed: 'not asked' }, core: {}, generated: {}, runs: {} }
const withModels = flags.includes('--models')
const plan = await settledPlan(pullRequest, withModels ? askedModels(answers) : undefined, read)
const written = {
  source: `https://github.com/${repository}/pull/${number} at ${head}`,
  input: { pullRequest, models: withModels ? answers : undefined },
  expected: expectedOf(plan),
}
const target = new URL(`../tests/cases/${name}.json`, import.meta.url)
await writeFile(target, formatCase(written))
console.log(`${fileURLToPath(target)}: ${String(pullRequest.files.length)} files, ${plan.problem === '' ? 'no problem' : plan.problem}`)
