import type { HunkRow } from '../../logic/hunks.ts'
import { isRecord } from '../../logic/json.ts'
import { diffRowOf } from '../../logic/linefolds.ts'
import type { Row } from '../../logic/pullrequest.ts'

type LineType = 'HUNK' | 'CONTEXT' | 'ADDITION' | 'DELETION'

const lineTypes: LineType[] = ['HUNK', 'CONTEXT', 'ADDITION', 'DELETION']

export type DiffLine = { type: LineType; text: string; left: number | undefined; right: number | undefined }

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

const headerRow = (header: string): Row => ({
  left: undefined,
  right: undefined,
  changed: false,
  blank: false,
  header,
  texts: { left: undefined, right: undefined },
})

const lineRow = (left: number | undefined, right: number | undefined, texts: HunkRow): Row => ({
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

const changedRows = (block: DiffLine[]): Row[] => {
  const next = block.findIndex((line, index) => line.type === 'DELETION' && block[index - 1]?.type === 'ADDITION')
  const first = next === -1 ? block : block.slice(0, next)
  const rows = pairedRows(
    first.filter(({ type }) => type === 'DELETION'),
    first.filter(({ type }) => type === 'ADDITION'),
  )
  return next === -1 ? rows : [...rows, ...changedRows(block.slice(next))]
}

export const copiedRows = (lines: DiffLine[]): Row[] =>
  lines.flatMap((line, index) => {
    if (line.type === 'HUNK') return [headerRow(line.text)]
    // An unchanged line's text has no marker on the page.
    const unmarked = line.text.slice(1)
    if (line.type === 'CONTEXT') return [lineRow(line.left, line.right, { left: unmarked, right: unmarked })]
    if (isChange(lines[index - 1])) return []
    const length = lines.slice(index).findIndex((later) => !isChange(later))
    return changedRows(lines.slice(index, length === -1 ? lines.length : index + length))
  })
