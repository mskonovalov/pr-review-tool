import type { HunkRange } from '../contract/hunk.ts'
import type { Bar } from '../contract/plan.ts'
import type { HunkLabel } from './hunks.ts'
import { lineFolds, type LinePart } from './linefolds.ts'
import { hunksOf, type Row } from './rows.ts'

const partText = (part: LinePart) => {
  if ('deleted' in part) return `… deleted body of ${part.deleted} …`
  if ('description' in part) return `… ${part.description} · ${part.reason} …`
  return part.side === 'after' ? `… moved from ${part.other}, unchanged …` : `… moved to ${part.other} …`
}

const partKind = (part: LinePart): Bar['kind'] => {
  if ('description' in part) return 'run'
  return 'deleted' in part ? 'deleted' : 'moved'
}

export const lineBars = (rows: Row[], parts: LinePart[]): Bar[] =>
  lineFolds(rows, parts).map(({ part, rows: size, range }) => ({
    kind: partKind(part),
    range,
    text: partText(part),
    title: `${String(size)} ${size === 1 ? 'line' : 'lines'} hidden · Show`,
  }))

export const hunkBars = (rows: Row[], labelOf: (range: HunkRange) => HunkLabel | undefined): Bar[] =>
  hunksOf(rows).flatMap(({ range, lines }): Bar[] => {
    const label = labelOf(range)
    return label === undefined
      ? []
      : [
          {
            kind: 'hunk',
            range,
            text: `${label.description}: ${label.reason} · ${String(lines.length)} lines hidden · Show`,
            title: '',
          },
        ]
  })
