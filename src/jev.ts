import { isRecord } from './choices.ts'
import { focuses, type Focus, type LabelledFile } from './focus.ts'
import { groupName } from './labels.ts'
import type { ChangeItem } from './semantic.ts'

export type Goal = { focus: Focus; confidence: number }

export const jevPath = '/lab/typesafe/v1/systemone'

const jevModel = 'jev-1.14.0'
const minGoalConfidence = 0.5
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
