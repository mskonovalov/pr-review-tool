import { isRecord } from './choices.ts'
import { movedCodeLabel, priorities, type Priority } from './labels.ts'
import { hunkHeaderPattern } from './selectors.ts'

export type HunkRange = { oldStart: number; oldLength: number; newStart: number; newLength: number }

export type HunkLabel = { path: string; range: HunkRange; description: string; priority: Priority; reason: string }

export type HunkLabels = { base: string; head: string; hunks: HunkLabel[] }

export type Comparison = { base: string; head: string }

export type HunkRow = { left: string | undefined; right: string | undefined }

const isChangedRow = ({ left, right }: HunkRow) => left === undefined || right === undefined || left !== right

// The page pairs a removed line with an added one in the same row; a diff lists a run's removed lines before its added ones.
export const formatHunkRows = (rows: HunkRow[]) =>
  rows
    .flatMap((row, index) => {
      if (!isChangedRow(row)) return [` ${row.left ?? ''}`]
      const removed = row.left === undefined ? [] : [row.left]
      const next = rows[index + 1]
      if (next !== undefined && isChangedRow(next)) return removed
      const runStart = rows.slice(0, index).findLastIndex((earlier) => !isChangedRow(earlier)) + 1
      return [...removed, ...rows.slice(runStart, index + 1).flatMap(({ right }) => (right === undefined ? [] : [right]))]
    })
    .join('\n')

const rangeLength = (digits: string | undefined) => (digits === undefined ? 1 : Number(digits))

export const parseHunkHeader = (text: string): HunkRange | undefined => {
  const match = hunkHeaderPattern.exec(text.trim())
  return match?.[1] === undefined || match[3] === undefined
    ? undefined
    : {
        oldStart: Number(match[1]),
        oldLength: rangeLength(match[2]),
        newStart: Number(match[3]),
        newLength: rangeLength(match[4]),
      }
}

export const formatHunkHeader = ({ oldStart, oldLength, newStart, newLength }: HunkRange) =>
  `@@ -${String(oldStart)},${String(oldLength)} +${String(newStart)},${String(newLength)} @@`

export const serialiseHunkLabels = ({ base, head, hunks }: HunkLabels) => ({
  base,
  head,
  hunks: hunks.map(({ range, ...label }) => ({ ...label, hunk: formatHunkHeader(range) })),
})

const sameRange = (first: HunkRange, second: HunkRange) =>
  first.oldStart === second.oldStart &&
  first.oldLength === second.oldLength &&
  first.newStart === second.newStart &&
  first.newLength === second.newLength

const commitPattern = /^[0-9a-f]{40}$/

const parseHunkLabel = (value: unknown): HunkLabel | undefined => {
  if (!isRecord(value)) return undefined
  const { path, hunk, description, reason } = value
  const priority = priorities.find((candidate) => candidate === value.priority)
  const range = typeof hunk === 'string' ? parseHunkHeader(hunk) : undefined
  return typeof path === 'string' &&
    typeof description === 'string' &&
    typeof reason === 'string' &&
    priority !== undefined &&
    range !== undefined
    ? { path, range, description, priority, reason }
    : undefined
}

export const parseHunkLabels = (value: unknown): HunkLabels | undefined => {
  if (!isRecord(value) || !Array.isArray(value.hunks)) return undefined
  const { base, head } = value
  const hunks = value.hunks.map(parseHunkLabel)
  return typeof base === 'string' &&
    typeof head === 'string' &&
    commitPattern.test(base) &&
    commitPattern.test(head) &&
    hunks.every((hunk) => hunk !== undefined)
    ? { base, head, hunks }
    : undefined
}

export const parseComparison = (value: unknown): Comparison | undefined => {
  const route = isRecord(value) && isRecord(value.payload) ? value.payload.pullRequestsChangesRoute : undefined
  const comparison = isRecord(route) ? route.comparison : undefined
  const fullDiff = isRecord(comparison) ? comparison.fullDiff : undefined
  if (!isRecord(fullDiff)) return undefined
  const { baseOid, headOid } = fullDiff
  return typeof baseOid === 'string' && typeof headOid === 'string' ? { base: baseOid, head: headOid } : undefined
}

const changedLines = (lines: (string | undefined)[]) =>
  lines.flatMap((line) => (line === undefined ? [] : [line.slice(1).trim()])).filter((line) => line !== '')

// Rows with a line on one side only: a line changed in place, such as one indented differently, pairs both sides in a row.
export const isMoveWithinHunk = (rows: HunkRow[]) => {
  const changed = rows.filter(isChangedRow)
  const removed = changedLines(changed.map(({ left }) => left))
  const added = changedLines(changed.map(({ right }) => right))
  return (
    removed.length > 0 &&
    removed.length === added.length &&
    removed.every((line, index) => line === added[index]) &&
    changed.every(({ left, right }) => left === undefined || right === undefined)
  )
}

export const movedHunkLabel = (path: string, range: HunkRange, priority: Priority): HunkLabel => ({
  path,
  range,
  description: movedCodeLabel,
  priority,
  reason: 'the same lines, moved within this hunk',
})

export const skimLabelFor = (labels: HunkLabels, comparison: Comparison, path: string, range: HunkRange) =>
  labels.base === comparison.base && labels.head === comparison.head
    ? labels.hunks.find((label) => label.path === path && label.priority === 'skim' && sameRange(label.range, range))
    : undefined
