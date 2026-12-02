import type { HunkRange } from './hunks.ts'

export type LineKinds = { before: string; after: string }

export type DiffRow = { left: number | undefined; right: number | undefined; changed: boolean }

export type MovedLines = { side: keyof LineKinds; start: number; end: number; other: string }

export type DeletedBody = { side: 'before'; start: number; end: number; deleted: string }

type LineRange = { start: number; end: number }

export type DescribedRun = {
  before: LineRange | undefined
  after: LineRange | undefined
  description: string
  reason: string
}

export type LinePart = MovedLines | DeletedBody | DescribedRun

export type Run = { first: number; last: number; range: HunkRange }

export type FoldKind = 'imports' | 'comments' | LinePart

export type LineFold = { kind: FoldKind; first: number; rows: number; range: HunkRange }

const lineKinds = { comment: 'c', import: 'i', blank: ' ' }

type Line = { side: keyof LineKinds; number: number }

const linesOf = (row: DiffRow): Line[] => {
  const left: Line[] = row.left === undefined ? [] : [{ side: 'before', number: row.left }]
  const right: Line[] = row.right === undefined ? [] : [{ side: 'after', number: row.right }]
  return [...left, ...right]
}

const covers = (part: LinePart, { side, number }: Line) => {
  const sameSide = 'side' in part && part.side === side ? part : undefined
  const range = 'description' in part ? part[side] : sameSide
  return range !== undefined && number >= range.start && number <= range.end
}

const movedPart = (row: DiffRow, parts: LinePart[]) => {
  const covering = linesOf(row).map(({ side, number }) =>
    parts.find((part) => covers(part, { side, number })),
  )
  return covering.every((part) => part !== undefined) ? covering[0] : undefined
}

const rowKind = (row: DiffRow, kinds: LineKinds, parts: LinePart[]): FoldKind | 'blank' | undefined => {
  if (!row.changed) return undefined
  const part = movedPart(row, parts)
  if (part !== undefined) return part
  const lines = linesOf(row).map(({ side, number }) => kinds[side][number - 1])
  if (lines.some((line) => line === undefined || !Object.values(lineKinds).includes(line))) return undefined
  if (lines.every((line) => line === lineKinds.blank)) return 'blank'
  return lines.includes(lineKinds.import) ? 'imports' : 'comments'
}

type Group = { kind: FoldKind; first: number; rows: DiffRow[] }

const groupRows = (rows: DiffRow[], kinds: LineKinds, parts: LinePart[]) =>
  rows.reduce<{ groups: Group[]; open: Group | undefined }>(
    ({ groups, open }, row, index) => {
      const kind = rowKind(row, kinds, parts)
      if (open !== undefined && (kind === open.kind || kind === 'blank')) {
        open.rows.push(row)
        return { groups, open }
      }
      if (kind === undefined || kind === 'blank') return { groups, open: undefined }
      const group = { kind, first: index, rows: [row] }
      return { groups: [...groups, group], open: group }
    },
    { groups: [], open: undefined },
  ).groups

const isLine = (row: DiffRow) => row.left !== undefined || row.right !== undefined

const hunkOf = (rows: DiffRow[], index: number) => {
  const before = rows.slice(0, index).findLastIndex((row) => !isLine(row))
  const after = rows.slice(index).findIndex((row) => !isLine(row))
  return { start: before + 1, end: after === -1 ? rows.length : index + after }
}

const withUnchangedRows = (groups: Group[], rows: DiffRow[], kinds: LineKinds, parts: LinePart[]): Group[] =>
  groups.map((group, position) => {
    const { start, end } = hunkOf(rows, group.first)
    const onlyFolded = rows.slice(start, end).every((row) => !row.changed || rowKind(row, kinds, parts) !== undefined)
    if (!onlyFolded) return group
    const previous = groups[position - 1]
    const next = groups[position + 1]
    const first = previous !== undefined && previous.first >= start ? group.first : start
    const last = next !== undefined && next.first < end ? next.first : end
    return { kind: group.kind, first, rows: rows.slice(first, last) }
  })

const numbers = (lines: (number | undefined)[]) => lines.flatMap((line) => (line === undefined ? [] : [line]))

const rangeOf = (rows: DiffRow[]): HunkRange => {
  const lefts = numbers(rows.map(({ left }) => left))
  const rights = numbers(rows.map(({ right }) => right))
  return { oldStart: lefts[0] ?? 0, oldLength: lefts.length, newStart: rights[0] ?? 0, newLength: rights.length }
}

export const lineFolds = (rows: DiffRow[], kinds: LineKinds, parts: LinePart[] = []): LineFold[] =>
  withUnchangedRows(groupRows(rows, kinds, parts), rows, kinds, parts).map(({ kind, first, rows: group }) => {
    return { kind, first, rows: group.length, range: rangeOf(group) }
  })

const contextRows = 3

export const changedRuns = (rows: DiffRow[]): Run[] =>
  rows.flatMap((row, index) => {
    if (!row.changed || rows[index - 1]?.changed === true) return []
    const length = rows.slice(index).findIndex((later) => !later.changed)
    const run = rows.slice(index, length === -1 ? rows.length : index + length)
    return [{ first: index, last: index + run.length - 1, range: rangeOf(run) }]
  })

export const withContext = (rows: DiffRow[], { first, last }: Run) => {
  const { start, end } = hunkOf(rows, first)
  return { first: Math.max(start, first - contextRows), last: Math.min(end - 1, last + contextRows) }
}

export const isRunFolded = ({ first, last }: Run, folds: LineFold[]) =>
  Array.from({ length: last - first + 1 }, (_, offset) => first + offset).every((index) =>
    folds.some((fold) => fold.first <= index && index < fold.first + fold.rows),
  )

const foldName = (kind: FoldKind) => {
  if (kind === 'imports') return 'imports'
  if (kind === 'comments') return 'comments only'
  if ('description' in kind) return kind.description
  return 'deleted' in kind ? 'deleted body' : 'moved code'
}

export const foldSummary = (rows: DiffRow[], folds: LineFold[], hunkReason: (run: Run) => string | undefined) => {
  const nameOf = (run: Run) => {
    if (!isRunFolded(run, folds)) return hunkReason(run)
    const fold = folds.find(({ first, rows: size }) => first <= run.first && run.first < first + size)
    return fold === undefined ? undefined : foldName(fold.kind)
  }
  const runs = changedRuns(rows)
  if (runs.length === 0 || !runs.every((run) => nameOf(run) !== undefined)) return undefined
  const names = runs.flatMap((run) => nameOf(run) ?? [])
  return [...new Set(names)]
    .map((name) => `${name} ${String(names.filter((other) => other === name).length)}`)
    .join(' · ')
}
