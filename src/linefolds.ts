import type { HunkRange } from './hunks.ts'

export type LineKinds = { before: string; after: string }

export type DiffRow = { left: number | undefined; right: number | undefined; changed: boolean }

export type FoldKind = 'imports' | 'comments'

export type LineFold = { kind: FoldKind; first: number; rows: number; range: HunkRange }

const lineKinds = { comment: 'c', import: 'i', blank: ' ' }

const rowKind = (row: DiffRow, kinds: LineKinds): FoldKind | 'blank' | undefined => {
  if (!row.changed) return undefined
  const lines = [
    ...(row.left === undefined ? [] : [kinds.before[row.left - 1]]),
    ...(row.right === undefined ? [] : [kinds.after[row.right - 1]]),
  ]
  if (lines.some((line) => line === undefined || !Object.values(lineKinds).includes(line))) return undefined
  if (lines.every((line) => line === lineKinds.blank)) return 'blank'
  return lines.includes(lineKinds.import) ? 'imports' : 'comments'
}

type Group = { kind: FoldKind; first: number; rows: DiffRow[] }

const groupRows = (rows: DiffRow[], kinds: LineKinds) =>
  rows.reduce<{ groups: Group[]; open: Group | undefined }>(
    ({ groups, open }, row, index) => {
      const kind = rowKind(row, kinds)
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

export const lineFolds = (rows: DiffRow[], kinds: LineKinds): LineFold[] =>
  groupRows(rows, kinds).map(({ kind, first, rows: group }) => {
    const lefts = numbers(group.map(({ left }) => left))
    const rights = numbers(group.map(({ right }) => right))
    return {
      kind,
      first,
      rows: group.length,
      range: { oldStart: lefts[0] ?? 0, oldLength: lefts.length, newStart: rights[0] ?? 0, newLength: rights.length },
    }
  })
