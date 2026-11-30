import type { HunkRange } from './hunks.ts'

export type LineKinds = { before: string; after: string }

export type DiffRow = { left: number | undefined; right: number | undefined; changed: boolean }

export type MovedLines = { side: keyof LineKinds; start: number; end: number; other: string }

export type FoldKind = 'imports' | 'comments' | MovedLines

export type LineFold = { kind: FoldKind; first: number; rows: number; range: HunkRange }

const lineKinds = { comment: 'c', import: 'i', blank: ' ' }

type Line = { side: keyof LineKinds; number: number }

const linesOf = (row: DiffRow): Line[] => {
  const left: Line[] = row.left === undefined ? [] : [{ side: 'before', number: row.left }]
  const right: Line[] = row.right === undefined ? [] : [{ side: 'after', number: row.right }]
  return [...left, ...right]
}

const movedPart = (row: DiffRow, moved: MovedLines[]) => {
  const parts = linesOf(row).map(({ side, number }) =>
    moved.find((part) => part.side === side && number >= part.start && number <= part.end),
  )
  return parts.every((part) => part !== undefined) ? parts[0] : undefined
}

const rowKind = (row: DiffRow, kinds: LineKinds, moved: MovedLines[]): FoldKind | 'blank' | undefined => {
  if (!row.changed) return undefined
  const part = movedPart(row, moved)
  if (part !== undefined) return part
  const lines = linesOf(row).map(({ side, number }) => kinds[side][number - 1])
  if (lines.some((line) => line === undefined || !Object.values(lineKinds).includes(line))) return undefined
  if (lines.every((line) => line === lineKinds.blank)) return 'blank'
  return lines.includes(lineKinds.import) ? 'imports' : 'comments'
}

type Group = { kind: FoldKind; first: number; rows: DiffRow[] }

const groupRows = (rows: DiffRow[], kinds: LineKinds, moved: MovedLines[]) =>
  rows.reduce<{ groups: Group[]; open: Group | undefined }>(
    ({ groups, open }, row, index) => {
      const kind = rowKind(row, kinds, moved)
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

const numbers = (lines: (number | undefined)[]) => lines.flatMap((line) => (line === undefined ? [] : [line]))

export const lineFolds = (rows: DiffRow[], kinds: LineKinds, moved: MovedLines[] = []): LineFold[] =>
  groupRows(rows, kinds, moved).map(({ kind, first, rows: group }) => {
    const lefts = numbers(group.map(({ left }) => left))
    const rights = numbers(group.map(({ right }) => right))
    return {
      kind,
      first,
      rows: group.length,
      range: { oldStart: lefts[0] ?? 0, oldLength: lefts.length, newStart: rights[0] ?? 0, newLength: rights.length },
    }
  })
