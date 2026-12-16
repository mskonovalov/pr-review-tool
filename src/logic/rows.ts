import { formatHunkRows, parseHunkHeader, type HunkRange } from './hunks.ts'
import { foldSummary, hiddenLines, lineFolds, type LinePart } from './linefolds.ts'
import type { Row } from './pullrequest.ts'

export const rowsDiff = (rows: Row[], first: number, last: number) => ({
  header: rows.slice(0, first).findLast(({ header }) => header !== undefined)?.header ?? '',
  diff: formatHunkRows(rows.slice(first, last + 1).map(({ texts }) => texts)),
})

export type Hunk = { range: HunkRange; lines: Row[] }

export const hunksOf = (rows: Row[]): Hunk[] => {
  const headers = rows.flatMap(({ header }, index) => (header === undefined ? [] : [{ header, index }]))
  return headers.flatMap(({ header, index }, position) => {
    const range = parseHunkHeader(header)
    const end = headers[position + 1]?.index ?? rows.length
    const lines = rows.slice(index + 1, end).filter(({ left, right }) => left !== undefined || right !== undefined)
    return range === undefined ? [] : [{ range, lines }]
  })
}

// What is hidden in a file, and how the file is summed up when that is every change in it. A hunk hidden whole is named by `skimmed`.
export const hiddenInRows = (rows: Row[], parts: LinePart[], skimmed: (hunk: HunkRange) => string | undefined) => {
  const folds = lineFolds(rows, parts)
  const reasons: (string | undefined)[] = []
  rows.forEach(({ header }, index) => {
    const hunk = header === undefined ? undefined : parseHunkHeader(header)
    const ownReason = hunk === undefined ? undefined : skimmed(hunk)
    reasons.push(header === undefined ? reasons[index - 1] : ownReason)
  })
  const inSkimmedHunk = new Set(rows.filter((_, index) => reasons[index] !== undefined))
  return {
    lines: hiddenLines(rows, folds, (row) => inSkimmedHunk.has(row)),
    summary: foldSummary(rows, folds, (run) => reasons[run.first]),
  }
}
