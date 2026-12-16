import type { Focus, Description } from '../../contract/vocabulary.ts'
import type { LabelledFile, ChangeItem } from '../../contract/plan.ts'
import type { HunkRange } from '../../contract/hunk.ts'
import type { DescribedRun } from '../linefolds.ts'

export type Goal = { focus: Focus; confidence: number }

export type RunAnswer = { description: Description; skim: number }

export type Intent = { intent: string; ticket: string | undefined }

// The questions put to language models. Each rejects when the model gives no answer.
export type Models = {
  intent: (title: string, description: string, branch: string) => Promise<Intent>
  goal: (title: string, description: string, files: LabelledFile[], changes: Map<string, ChangeItem[]>) => Promise<Goal>
  // Undefined when the answer cannot be read.
  core: (intent: string, file: LabelledFile, changes: ChangeItem[]) => Promise<number | undefined>
  // Undefined when the answer cannot be read.
  run: (
    title: string,
    file: LabelledFile,
    changes: ChangeItem[],
    header: string,
    diff: string,
    catalogue: Description[],
  ) => Promise<RunAnswer | undefined>
  generated: (path: string, text: string) => Promise<boolean>
}

const minGoalConfidence = 0.5
const minSkimProbability = 0.8

export const trustedFocus = ({ focus, confidence }: Goal) => (confidence >= minGoalConfidence ? focus : undefined)

export const goalNote = (goal: Goal) => {
  const answer = `${goal.focus} ${goal.confidence.toFixed(2)}`
  return trustedFocus(goal) === undefined ? `Jev: unsure (${answer})` : `Jev: ${answer}`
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
