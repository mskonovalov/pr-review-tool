import type { Plan } from '../../src/contract/plan.ts'
import type { PageRow, PullRequest, ReviewFile } from '../../src/contract/pullrequest.ts'
import { defaultSettings } from '../../src/core/choices.ts'
import type { Models } from '../../src/core/models/models.ts'
import { startReview, type Context, type Reviewer } from '../../src/core/review.ts'

// What the contract tests stand on: the core's own entry point, the contract's data, and models made of plain functions.

export const header = (text: string): PageRow => ({
  left: undefined,
  right: undefined,
  header: text,
  texts: { left: undefined, right: undefined },
})

export const line = (left: number | undefined, right: number | undefined, before?: string, after?: string): PageRow => ({
  left,
  right,
  header: undefined,
  texts: { left: before, right: after },
})

// One hunk that adds a line after an unchanged one.
export const addedLine = (text: string): PageRow[] => [
  header('@@ -1,1 +1,2 @@'),
  line(1, 1, 'keep()', 'keep()'),
  line(undefined, 2, undefined, `+${text}`),
]

export const file = (path: string, known: Partial<ReviewFile> = {}): ReviewFile => ({
  path,
  status: 'modified',
  additions: 1,
  deletions: 0,
  rows: addedLine('change()'),
  changes: [],
  unread: false,
  text: 'written by hand',
  ...known,
})

export const pullRequest = (files: ReviewFile[], known: Partial<PullRequest> = {}): PullRequest => ({
  title: 'Retry uploads that fail',
  conversation: { description: 'Uploads are retried three times.', branch: 'retry-uploads' },
  commits: 'read',
  files,
  ...known,
})

export const context = (known: Partial<Context> = {}): Context => ({
  settings: defaultSettings,
  choices: {},
  hunkLabels: undefined,
  comparison: undefined,
  asking: true,
  withIntent: true,
  ...known,
})

export const signedOut = context({ asking: false, withIntent: false })

export const reviewer = (known: Partial<Reviewer> = {}): Reviewer => ({
  focus: undefined,
  showAll: false,
  opened: new Set(),
  closed: new Set(),
  ...known,
})

const notAsked = (question: string) => () => Promise.reject(new Error(`${question} was not expected`))

export const silent: Models = {
  intent: notAsked('intent'),
  goal: notAsked('goal'),
  core: notAsked('core'),
  run: notAsked('run'),
  generated: notAsked('generated'),
}

// Models that answer as told and write down each question in a short form, so a test can say what was asked.
export const recording = (answers: Partial<Models> = {}) => {
  const asked: string[] = []
  const models: Models = {
    intent: (title, description, branch) => {
      asked.push(`intent ${title}`)
      return (answers.intent ?? (() => Promise.resolve({ intent: 'Retry failed uploads.', ticket: undefined })))(
        title,
        description,
        branch,
      )
    },
    goal: (title, description, files, changes) => {
      asked.push(`goal ${files.map(({ path }) => path).join(' ')}`)
      return (answers.goal ?? (() => Promise.resolve({ focus: 'feature/fix', confidence: 0.9 })))(
        title,
        description,
        files,
        changes,
      )
    },
    core: (intent, labelled, changes) => {
      asked.push(`core ${labelled.path}`)
      return (answers.core ?? (() => Promise.resolve(0.1)))(intent, labelled, changes)
    },
    run: (title, labelled, changes, hunk, diff, catalogue) => {
      asked.push(`run ${labelled.path} ${hunk}`)
      return (
        answers.run ??
        (() => Promise.resolve({ description: { label: 'behaviour change', priority: 'review' as const }, skim: 0 }))
      )(title, labelled, changes, hunk, diff, catalogue)
    },
    generated: (path, text) => {
      asked.push(`generated ${path}`)
      return (answers.generated ?? (() => Promise.resolve(false)))(path, text)
    },
  }
  return { models, asked }
}

export const nextTurn = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

// Plans again after each answer until the plan no longer waits.
export const settled = async (plan: () => Plan, turns = 100): Promise<Plan> => {
  const current = plan()
  if (!current.waiting) return current
  if (turns === 0) throw new Error('the plan never settled')
  await nextTurn()
  return settled(plan, turns - 1)
}

export const review = (models: Models = silent) => startReview(models, () => undefined)

export const planned = (plan: Plan, path: string) => {
  const found = plan.files.find((entry) => entry.path === path)
  if (found === undefined) throw new Error(`${path} is not in the plan`)
  return found
}

export const sectionsOf = (plan: Plan) =>
  plan.sections.map(({ heading, entries }) => `${heading}: ${entries.map(({ file: entry }) => entry.path).join(', ')}`)
