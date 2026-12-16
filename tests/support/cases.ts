import { createHash } from 'node:crypto'
import { isRecord } from '../../src/contract/json.ts'
import type { Plan } from '../../src/contract/plan.ts'
import {
  changeTypes,
  fileStatuses,
  type PageRow,
  type PullRequest,
  type ReviewFile,
  type SemanticChange,
} from '../../src/contract/pullrequest.ts'
import { focuses, priorities } from '../../src/contract/vocabulary.ts'
import { defaultSettings } from '../../src/core/choices.ts'
import type { Goal, Intent, Models, RunAnswer } from '../../src/core/models/models.ts'
import { startReview } from '../../src/core/review.ts'

type Failed = { failed: string }

// What the models answered about one pull request. JSON has no undefined, so an answer that could not be read is null.
export type Answers = {
  intent: Intent | Failed
  goal: Goal | Failed
  core: Record<string, number | null>
  generated: Record<string, boolean>
  runs: Record<string, RunAnswer | null>
}

// A pull request as the input hands it over, with the models' answers, or without any for a reviewer who is not signed in.
export type CaseInput = { pullRequest: PullRequest; models: Answers | undefined }

export type Case = { source: string; input: CaseInput; expected: unknown }

// The diff of a run is long and holds every character a key must not, so a digest stands in for it.
export const runKey = (path: string, header: string, diff: string) =>
  `${path} #${createHash('sha256').update(`${header}\n${diff}`).digest('hex').slice(0, 12)}`

const recorded = <T>(answer: T | undefined, question: string): Promise<T> =>
  answer === undefined ? Promise.reject(new Error(`no answer recorded for ${question}`)) : Promise.resolve(answer)

export const recordedModels = ({ intent, goal, core, generated, runs }: Answers): Models => ({
  intent: () => ('failed' in intent ? Promise.reject(new Error(intent.failed)) : Promise.resolve(intent)),
  goal: () => ('failed' in goal ? Promise.reject(new Error(goal.failed)) : Promise.resolve(goal)),
  core: async (_intent, { path }) => (await recorded(core[path], `the score of ${path}`)) ?? undefined,
  run: async (_title, { path }, _changes, header, diff) =>
    (await recorded(runs[runKey(path, header, diff)], `a run of ${path}`)) ?? undefined,
  generated: (path) => recorded(generated[path], `whether ${path} is generated`),
})

const unasked: Models = {
  intent: () => Promise.reject(new Error('not signed in')),
  goal: () => Promise.reject(new Error('not signed in')),
  core: () => Promise.reject(new Error('not signed in')),
  run: () => Promise.reject(new Error('not signed in')),
  generated: () => Promise.reject(new Error('not signed in')),
}

const maxRounds = 2_000

// The plan once nothing is read or asked any more. `read` fills in what a plan wants read before the next round.
export const settledPlan = async (
  pullRequest: PullRequest,
  models: Models | undefined,
  read: (plan: Plan) => Promise<void>,
): Promise<Plan> => {
  const review = startReview(models ?? unasked, () => undefined)
  const context = {
    settings: defaultSettings,
    choices: {},
    hunkLabels: undefined,
    comparison: undefined,
    asking: models !== undefined,
    withIntent: models !== undefined,
  }
  const reviewer = { focus: undefined, showAll: false, opened: new Set<string>(), closed: new Set<string>() }
  const round = async (left: number): Promise<Plan> => {
    const plan = review.plan(pullRequest, context, reviewer)
    if (!plan.waiting) return plan
    if (left === 0) throw new Error('the plan never settled')
    await read(plan)
    return round(left - 1)
  }
  return round(maxRounds)
}

export const nextRound = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

// The plan as a case keeps it: a section names its files, which the list of files already describes in full.
export const expectedOf = (plan: Plan): unknown =>
  JSON.parse(
    JSON.stringify({
      ...plan,
      sections: plan.sections.map(({ heading, entries }) => ({
        heading,
        files: entries.map(({ file }) => file.path),
      })),
    }),
  )

const numberOrUndefined = (value: unknown) => (typeof value === 'number' ? value : undefined)

const stringOrUndefined = (value: unknown) => (typeof value === 'string' ? value : undefined)

const parseRow = (value: unknown): PageRow => {
  const texts = isRecord(value) && isRecord(value.texts) ? value.texts : {}
  const row = isRecord(value) ? value : {}
  return {
    left: numberOrUndefined(row.left),
    right: numberOrUndefined(row.right),
    header: stringOrUndefined(row.header),
    texts: { left: stringOrUndefined(texts.left), right: stringOrUndefined(texts.right) },
  }
}

const parseChange = (value: unknown): SemanticChange => {
  if (!isRecord(value)) throw new Error('a semantic change is no object')
  const { path, entityType, name, startLine, endLine, content } = value
  const changeType = changeTypes.find((candidate) => candidate === value.changeType)
  if (
    typeof path !== 'string' ||
    typeof entityType !== 'string' ||
    typeof name !== 'string' ||
    typeof startLine !== 'number' ||
    typeof endLine !== 'number' ||
    typeof content !== 'string' ||
    changeType === undefined
  )
    throw new Error('a semantic change lacks a field')
  return {
    path,
    changeType,
    entityType,
    name,
    oldName: stringOrUndefined(value.oldName),
    startLine,
    endLine,
    cosmetic: value.cosmetic === true,
    content,
  }
}

const parseFile = (value: unknown): ReviewFile => {
  if (!isRecord(value)) throw new Error('a file is no object')
  const { path, additions, deletions } = value
  const status = fileStatuses.find((candidate) => candidate === value.status)
  if (typeof path !== 'string' || typeof additions !== 'number' || typeof deletions !== 'number' || status === undefined)
    throw new Error('a file lacks a field')
  return {
    path,
    status,
    additions,
    deletions,
    rows: Array.isArray(value.rows) ? value.rows.map(parseRow) : undefined,
    changes: Array.isArray(value.changes) ? value.changes.map(parseChange) : undefined,
    unread: value.unread === true,
    text: stringOrUndefined(value.text),
  }
}

const parsePullRequest = (value: unknown): PullRequest => {
  if (!isRecord(value) || typeof value.title !== 'string' || !Array.isArray(value.files))
    throw new Error('the pull request lacks a field')
  const { conversation } = value
  const commits = (['reading', 'read', 'unread'] satisfies PullRequest['commits'][]).find(
    (candidate) => candidate === value.commits,
  )
  if (commits === undefined) throw new Error('the pull request does not say whether its commits are read')
  return {
    title: value.title,
    conversation:
      isRecord(conversation) && typeof conversation.description === 'string' && typeof conversation.branch === 'string'
        ? { description: conversation.description, branch: conversation.branch }
        : undefined,
    commits,
    files: value.files.map(parseFile),
  }
}

const parseFailed = (value: unknown): Failed | undefined =>
  isRecord(value) && typeof value.failed === 'string' ? { failed: value.failed } : undefined

const parseIntent = (value: unknown): Intent | Failed => {
  const failed = parseFailed(value)
  if (failed !== undefined) return failed
  if (!isRecord(value) || typeof value.intent !== 'string') throw new Error('the intent lacks a field')
  return { intent: value.intent, ticket: stringOrUndefined(value.ticket) }
}

const parseGoal = (value: unknown): Goal | Failed => {
  const failed = parseFailed(value)
  if (failed !== undefined) return failed
  const focus = isRecord(value) ? focuses.find((candidate) => candidate === value.focus) : undefined
  if (!isRecord(value) || focus === undefined || typeof value.confidence !== 'number')
    throw new Error('the goal lacks a field')
  return { focus, confidence: value.confidence }
}

const parseRun = (value: unknown): RunAnswer | null => {
  if (value === null) return null
  const description = isRecord(value) && isRecord(value.description) ? value.description : undefined
  const priority = priorities.find((candidate) => candidate === description?.priority)
  if (!isRecord(value) || typeof description?.label !== 'string' || priority === undefined || typeof value.skim !== 'number')
    throw new Error('a run answer lacks a field')
  return { description: { label: description.label, priority }, skim: value.skim }
}

const entriesOf = <T>(value: unknown, parse: (item: unknown) => T): Record<string, T> =>
  Object.fromEntries(Object.entries(isRecord(value) ? value : {}).map(([key, item]) => [key, parse(item)]))

const parseAnswers = (value: unknown): Answers | undefined => {
  if (!isRecord(value)) return undefined
  return {
    intent: parseIntent(value.intent),
    goal: parseGoal(value.goal),
    core: entriesOf(value.core, (score) => (typeof score === 'number' ? score : null)),
    generated: entriesOf(value.generated, (generated) => generated === true),
    runs: entriesOf(value.runs, parseRun),
  }
}

export const parseCase = (value: unknown): Case => {
  if (!isRecord(value) || typeof value.source !== 'string' || !isRecord(value.input))
    throw new Error('the case lacks a field')
  return {
    source: value.source,
    input: { pullRequest: parsePullRequest(value.input.pullRequest), models: parseAnswers(value.input.models) },
    expected: value.expected,
  }
}

const maxLineLength = 160

const onOneLine = (text: string) =>
  text.replace(/([{[])\n\s*([^{}[\]]*?)\n\s*([}\]])/g, (whole, open: string, inside: string, close: string) => {
    const line = `${open} ${inside.replace(/\n\s*/g, ' ')} ${close}`
    return line.length > maxLineLength ? whole : line
  })

const settledText = (text: string): string => {
  const shorter = onOneLine(text)
  return shorter === text ? text : settledText(shorter)
}

// Small objects and lists, such as a row of a diff, take one line each, so that a change to a case reads as a diff.
export const formatCase = (written: Case) => `${settledText(JSON.stringify(written, undefined, 1))}\n`
