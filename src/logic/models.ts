import type { Focus } from './focus.ts'
import type { HunkRange } from './hunks.ts'
import type { Description } from './labels.ts'
import type { DescribedRun } from './linefolds.ts'

export type Goal = { focus: Focus; confidence: number }

export type RunAnswer = { description: Description; skim: number }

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
