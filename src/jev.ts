import { isRecord } from './choices.ts'
import { focuses, type Focus, type LabelledFile } from './focus.ts'
import type { HunkRange } from './hunks.ts'
import { groupName, movedCodeLabel, statusLabels, type Description } from './labels.ts'
import type { DescribedRun } from './linefolds.ts'
import type { ChangeItem } from './semantic.ts'

export type Goal = { focus: Focus; confidence: number }

export type RunAnswer = { description: Description; skim: number }

export type StoredAnswer = { at: number; body: string }

export const jevPath = '/lab/typesafe/v1/systemone'
export const jevAnswerKeyPrefix = 'jevAnswer:'

const maxAnswerAgeMs = 14 * 24 * 60 * 60 * 1000

const jevModel = 'jev-1.14.0'
const minGoalConfidence = 0.5
const minSkimProbability = 0.8
const maxRunLength = 20_000
const minGeneratedProbability = 0.8
const headLines = 40
const maxHeadLength = 4_000
const maxDescriptionLength = 4_000
// Jev reads at most 32,000 tokens of state and question together.
const maxStateLength = 40_000

// Asked what the change does, Jev is split when a refactor's description mentions a change in behaviour; asked what the author calls it, it is not.
const goalInstructions =
  'What kind of change does the author say this pull request is? Go by the title first, then the description, then the changed files.'

const goalCriteria: Record<Focus, string> = {
  'feature/fix':
    'The author presents it as a new feature, a behaviour change or a bug fix: the product or its infrastructure is meant to do something new or different.',
  refactor:
    'The author presents it as a refactor: code is moved, renamed, extracted or rewired, and any change in behaviour is a side effect, not the aim.',
  docs: 'The author presents it as a change to documentation, guides or comments; code is untouched or changed only incidentally.',
  tests: 'The author presents it as a change to tests; the code under test is untouched or changed only incidentally.',
}

const fileLines = (file: LabelledFile, changes: ChangeItem[]) => [
  `${file.path} (${groupName(file.group).toLowerCase()}, +${String(file.additions)} -${String(file.deletions)})`,
  ...changes.map((change) => `  ${change.title}`),
]

export const goalRequest = (
  title: string,
  description: string,
  files: LabelledFile[],
  changes: Map<string, ChangeItem[]>,
) => ({
  model: jevModel,
  state: [
    `Pull request title: ${title}`,
    `Description:\n${description.slice(0, maxDescriptionLength)}`,
    `Changed files:\n${files.flatMap((file) => fileLines(file, changes.get(file.path) ?? [])).join('\n')}`,
  ]
    .join('\n\n')
    .slice(0, maxStateLength),
  questions: {
    goal: { type: 'choice', instructions: goalInstructions, criteria: goalCriteria },
  },
})

export const parseGoal = (value: unknown): Goal | undefined => {
  const answers = isRecord(value) ? value.answers : undefined
  const goal = isRecord(answers) ? answers.goal : undefined
  if (!isRecord(goal)) return undefined
  const focus = focuses.find((candidate) => candidate === goal.choice)
  return focus !== undefined && typeof goal.confidence === 'number' ? { focus, confidence: goal.confidence } : undefined
}

export const trustedFocus = ({ focus, confidence }: Goal) => (confidence >= minGoalConfidence ? focus : undefined)

export const goalNote = (goal: Goal) => {
  const answer = `${goal.focus} ${goal.confidence.toFixed(2)}`
  return trustedFocus(goal) === undefined ? `Jev: unsure (${answer})` : `Jev: ${answer}`
}

const definitions: Record<string, string> = {
  'behaviour change': 'Code that adds or changes conditions, computations, data written or sent, or error handling.',
  'config value change':
    'Infrastructure or runtime configuration whose values change: environment variables, sizes, topics, permissions, alerts.',
  'pass-through wrapper':
    'A thin class or function that only forwards a call or picks and reshapes fields from another result, with at most a trivial failure check.',
  wiring: 'Dependency injection, module or plugin registration, constructor parameters or exports only.',
  'type declarations': 'Types, interfaces, fields or enums only.',
  'rename or signature':
    'Identifiers renamed or a signature changed with its call sites updated; behaviour unchanged.',
  'dead code removal': 'Code deleted and not replaced.',
  'comments only': 'Only comments or documentation text changed.',
  imports: 'Only import statements added, removed or reordered.',
  'imports and comments': 'Only import statements and comments or documentation text changed; no other code.',
  'new dependency': 'A package added to a dependency manifest or lock file.',
  'dependency update': 'The version of an existing dependency changed in a manifest or lock file.',
  'tests for new behaviour': 'Tests added or changed to cover new or changed behaviour.',
  'mechanical test update': 'Tests updated mechanically for renames, moved code or changed fixtures.',
}

// A run can hold an import change and a comment change, which neither description fits alone.
const combined = { label: 'imports and comments', parts: ['imports', 'comments only'] }

const combinedChoice = (catalogue: Description[]): Description[] => {
  const parts = catalogue.filter(({ label }) => combined.parts.includes(label))
  const known = catalogue.some(({ label }) => label === combined.label)
  return known || parts.length < combined.parts.length
    ? []
    : [{ label: combined.label, priority: parts.every(({ priority }) => priority === 'skim') ? 'skim' : 'review' }]
}

// Jev sees one run, so it can only guess that deleted lines went elsewhere; a move is found by matching lines instead.
const runChoices = (catalogue: Description[]) => [
  ...catalogue.filter(({ label }) => label !== movedCodeLabel && !Object.values(statusLabels).includes(label)),
  ...combinedChoice(catalogue),
]

export const runRequest = (
  title: string,
  file: LabelledFile,
  changes: ChangeItem[],
  header: string,
  diff: string,
  catalogue: Description[],
) => ({
  model: jevModel,
  state: [
    `Pull request title: ${title}`,
    `File: ${fileLines(file, changes).join('\n')}`,
    `Portion of the diff:\n${header}\n${diff.slice(0, maxRunLength)}`,
  ]
    .join('\n\n')
    .slice(0, maxStateLength),
  questions: {
    description: {
      type: 'choice',
      instructions: 'Which one description best fits this portion of the diff?',
      criteria: Object.fromEntries(runChoices(catalogue).map(({ label }) => [label, definitions[label] ?? label])),
    },
  },
})

export const parseRunAnswer = (value: unknown, catalogue: Description[]): RunAnswer | undefined => {
  const answers = isRecord(value) ? value.answers : undefined
  const answer = isRecord(answers) ? answers.description : undefined
  const probabilities = isRecord(answer) ? answer.probabilities : undefined
  if (!isRecord(answer) || !isRecord(probabilities)) return undefined
  const choices = runChoices(catalogue)
  const description = choices.find(({ label }) => label === answer.choice)
  const skim = choices
    .filter(({ priority }) => priority === 'skim')
    .map(({ label }) => probabilities[label])
    .reduce<number>((sum, probability) => (typeof probability === 'number' ? sum + probability : sum), 0)
  return description === undefined ? undefined : { description, skim }
}

const lineRange = (start: number, length: number) =>
  length === 0 ? undefined : { start, end: start + length - 1 }

// Jev can be split between two descriptions that are both skimmed, so what counts is the probability of all of those together.
export const describedRun = (range: HunkRange, { description, skim }: RunAnswer): DescribedRun | undefined =>
  description.priority === 'skim' && skim >= minSkimProbability
    ? {
        before: lineRange(range.oldStart, range.oldLength),
        after: lineRange(range.newStart, range.newLength),
        description: description.label,
        reason: `Jev ${skim.toFixed(2)}`,
      }
    : undefined

export const generatedRequest = (path: string, content: string) => ({
  model: jevModel,
  state: `File: ${path}\n\nFirst lines of the file:\n${content.split('\n').slice(0, headLines).join('\n').slice(0, maxHeadLength)}`,
  questions: {
    generated: { type: 'noul', instructions: 'Was this file generated by a tool, rather than written by hand?' },
  },
})

export const parseGenerated = (value: unknown) => {
  const answers = isRecord(value) ? value.answers : undefined
  const answer = isRecord(answers) ? answers.generated : undefined
  return isRecord(answer) && typeof answer.noul === 'number' && answer.noul >= minGeneratedProbability
}

export const coreRequest = (intent: string, file: LabelledFile, changes: ChangeItem[]) => ({
  model: jevModel,
  state: `Pull request intent: ${intent}\n\nFile: ${fileLines(file, changes).join('\n')}`.slice(0, maxStateLength),
  questions: {
    core: {
      type: 'noul',
      instructions:
        "Is the pull request's intended change itself made in this file, so that a reviewer has to read the file to check it? Answer no for a file that only follows from the change, such as a lock file, a generated file, a changelog or a snapshot.",
    },
  },
})

export const parseCore = (value: unknown) => {
  const answers = isRecord(value) ? value.answers : undefined
  const answer = isRecord(answers) ? answers.core : undefined
  return isRecord(answer) && typeof answer.noul === 'number' ? answer.noul : undefined
}

// The key is a digest, so a stored answer holds nothing of the diff it was given for.
export const jevAnswerKey = async (request: string) => {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(request)))
  return `${jevAnswerKeyPrefix}${Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

export const parseStoredAnswer = (value: unknown): StoredAnswer | undefined =>
  isRecord(value) && typeof value.at === 'number' && typeof value.body === 'string'
    ? { at: value.at, body: value.body }
    : undefined

export const recentAnswer = (stored: StoredAnswer | undefined, now: number, maxAgeMs: number) =>
  stored !== undefined && now - stored.at <= maxAgeMs ? stored.body : undefined

export const oldAnswerKeys = (stored: Record<string, unknown>, now: number) =>
  Object.entries(stored)
    .filter(([key]) => key.startsWith(jevAnswerKeyPrefix))
    .filter(([, value]) => now - (parseStoredAnswer(value)?.at ?? 0) > maxAnswerAgeMs)
    .map(([key]) => key)
