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

const isLine = (row: DiffRow) => row.left !== undefined || row.right !== undefined

const hunkOf = (rows: DiffRow[], index: number) => {
  const before = rows.slice(0, index).findLastIndex((row) => !isLine(row))
  const after = rows.slice(index).findIndex((row) => !isLine(row))
  return { start: before + 1, end: after === -1 ? rows.length : index + after }
}

const withUnchangedRows = (groups: Group[], rows: DiffRow[], kinds: LineKinds, moved: MovedLines[]): Group[] =>
  groups.map((group, position) => {
    const { start, end } = hunkOf(rows, group.first)
    const onlyFolded = rows.slice(start, end).every((row) => !row.changed || rowKind(row, kinds, moved) !== undefined)
    if (!onlyFolded) return group
    const previous = groups[position - 1]
    const next = groups[position + 1]
    const first = previous !== undefined && previous.first >= start ? group.first : start
    const last = next !== undefined && next.first < end ? next.first : end
    return { kind: group.kind, first, rows: rows.slice(first, last) }
  })

const numbers = (lines: (number | undefined)[]) => lines.flatMap((line) => (line === undefined ? [] : [line]))

export const lineFolds = (rows: DiffRow[], kinds: LineKinds, moved: MovedLines[] = []): LineFold[] =>
  withUnchangedRows(groupRows(rows, kinds, moved), rows, kinds, moved).map(({ kind, first, rows: group }) => {
    const lefts = numbers(group.map(({ left }) => left))
    const rights = numbers(group.map(({ right }) => right))
    return {
      kind,
      first,
      rows: group.length,
      range: { oldStart: lefts[0] ?? 0, oldLength: lefts.length, newStart: rights[0] ?? 0, newLength: rights.length },
    }
  })
