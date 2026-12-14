import { isRecord } from './choices.ts'
import { formatHunkRows, isMoveWithinHunk, parseHunkHeader, type HunkRow } from './hunks.ts'
import { movedCodeLabel } from './labels.ts'
import {
  changedRuns,
  diffRowOf,
  foldSummary,
  hiddenLines,
  hunkOf,
  lineFolds,
  type DiffRow,
  type LinePart,
  type Run,
} from './linefolds.ts'

type LineType = 'HUNK' | 'CONTEXT' | 'ADDITION' | 'DELETION'

const lineTypes: LineType[] = ['HUNK', 'CONTEXT', 'ADDITION', 'DELETION']

export type DiffLine = { type: LineType; text: string; left: number | undefined; right: number | undefined }

// A row as the page's split view would show it: the hunk's header, or a line with the text of each side.
export type CopiedRow = DiffRow & { header: string | undefined; texts: HunkRow }

// A file that was added has no line numbers on the left, and one that was removed none on the right.
const isLineNumber = (value: unknown) => typeof value === 'number' || value === null

const parseDiffLine = (value: unknown): DiffLine[] => {
  if (!isRecord(value)) return []
  const { text, left, right } = value
  const type = lineTypes.find((candidate) => candidate === value.type)
  return type !== undefined && typeof text === 'string' && isLineNumber(left) && isLineNumber(right)
    ? [{ type, text, left: typeof left === 'number' ? left : undefined, right: typeof right === 'number' ? right : undefined }]
    : []
}

const parseDiffEntry = (value: unknown): [string, DiffLine[]][] => {
  if (!isRecord(value) || typeof value.path !== 'string' || !Array.isArray(value.diffLines)) return []
  const lines = value.diffLines.flatMap(parseDiffLine)
  return lines.length > 0 && lines.length === value.diffLines.length ? [[value.path, lines]] : []
}

// The diffs GitHub sends with the page or on request; a file whose lines it left out, or that hold a line of an unknown kind, is not among them.
export const parseDiffEntries = (value: unknown): Map<string, DiffLine[]> =>
  new Map((Array.isArray(value) ? value : []).flatMap(parseDiffEntry))

const headerRow = (header: string): CopiedRow => ({
  left: undefined,
  right: undefined,
  changed: false,
  blank: false,
  header,
  texts: { left: undefined, right: undefined },
})

const lineRow = (left: number | undefined, right: number | undefined, texts: HunkRow): CopiedRow => ({
  ...diffRowOf(left, right, texts),
  header: undefined,
  texts,
})

const isChange = (line: DiffLine | undefined) => line?.type === 'ADDITION' || line?.type === 'DELETION'

// The page puts a removed line and the added line that takes its place in one row.
const pairedRows = (removed: DiffLine[], added: DiffLine[]) =>
  Array.from({ length: Math.max(removed.length, added.length) }, (_, index) =>
    lineRow(removed[index]?.left, added[index]?.right, { left: removed[index]?.text, right: added[index]?.text }),
  )

const changedRows = (block: DiffLine[]): CopiedRow[] => {
  const next = block.findIndex((line, index) => line.type === 'DELETION' && block[index - 1]?.type === 'ADDITION')
  const first = next === -1 ? block : block.slice(0, next)
  const rows = pairedRows(
    first.filter(({ type }) => type === 'DELETION'),
    first.filter(({ type }) => type === 'ADDITION'),
  )
  return next === -1 ? rows : [...rows, ...changedRows(block.slice(next))]
}

export const copiedRows = (lines: DiffLine[]): CopiedRow[] =>
  lines.flatMap((line, index) => {
    if (line.type === 'HUNK') return [headerRow(line.text)]
    // An unchanged line's text has no marker on the page.
    const unmarked = line.text.slice(1)
    if (line.type === 'CONTEXT') return [lineRow(line.left, line.right, { left: unmarked, right: unmarked })]
    if (isChange(lines[index - 1])) return []
    const length = lines.slice(index).findIndex((later) => !isChange(later))
    return changedRows(lines.slice(index, length === -1 ? lines.length : index + length))
  })

export const copiedDiff = (rows: CopiedRow[], first: number, last: number) => ({
  header: rows.slice(0, first).findLast(({ header }) => header !== undefined)?.header ?? '',
  diff: formatHunkRows(rows.slice(first, last + 1).map(({ texts }) => texts)),
})

export const isCopiedMove = (rows: CopiedRow[], index: number) => {
  const { start, end } = hunkOf(rows, index)
  return isMoveWithinHunk(rows.slice(start, end).map(({ texts }) => texts))
}

// A hunk that holds the body of something deleted is not hidden whole: the body already is.
const movedHunkRows = (rows: CopiedRow[], { first }: Run, parts: LinePart[]) => {
  const { start, end } = hunkOf(rows, first)
  const range = parseHunkHeader(rows[start - 1]?.header ?? '')
  const holdsBody =
    range !== undefined &&
    parts.some(
      (part) => 'deleted' in part && part.start >= range.oldStart && part.end < range.oldStart + range.oldLength,
    )
  return isCopiedMove(rows, first) && !holdsBody ? rows.slice(start, end) : []
}

// What Files changed hides in a file, and how it sums the file up when that is every change in it.
export const hiddenInCopy = (rows: CopiedRow[], parts: LinePart[], movesSkimmed: boolean) => {
  const folds = lineFolds(rows, parts)
  const moved = new Set(movesSkimmed ? changedRuns(rows).flatMap((run) => movedHunkRows(rows, run, parts)) : [])
  const inMovedHunk = (row: CopiedRow | undefined) => row !== undefined && moved.has(row)
  return {
    lines: hiddenLines(rows, folds, inMovedHunk),
    summary: foldSummary(rows, folds, (run) => (inMovedHunk(rows[run.first]) ? movedCodeLabel : undefined)),
  }
}
