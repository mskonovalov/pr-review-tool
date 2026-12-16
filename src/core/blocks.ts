import { isMoveWithinHunk } from './hunks.ts'
import type { HunkRow } from '../contract/hunk.ts'
import type { DiffRow, MovedLines } from './linefolds.ts'

export type TextRow = DiffRow & { texts: HunkRow }

type Line = { number: number; text: string }

type Block = { before: number; after: number; length: number }

const minCodeLines = 3
const minCodeCharacters = 20

const isLine = (row: TextRow) => row.left !== undefined || row.right !== undefined

const hunksOf = (rows: TextRow[]) =>
  rows
    .flatMap((row, index) => {
      const previous = rows[index - 1]
      return isLine(row) && (previous === undefined || !isLine(previous)) ? [index] : []
    })
    .map((start) => {
      const length = rows.slice(start).findIndex((row) => !isLine(row))
      return rows.slice(start, length === -1 ? rows.length : start + length)
    })

// Indentation is kept: lines indented differently were changed where they are, as when a condition is put around them.
const changedLines = (rows: TextRow[], side: 'left' | 'right'): Line[] =>
  rows.flatMap((row) => {
    const number = row[side]
    const text = row.texts[side]
    return row.changed && number !== undefined && text !== undefined ? [{ number, text: text.slice(1) }] : []
  })

const codeCharacters = (text: string) => text.match(/[\p{L}\p{N}]/gu)?.length ?? 0

const isNext = (lines: Line[], index: number) => {
  const line = lines[index]
  const previous = lines[index - 1]
  return line !== undefined && previous !== undefined && line.number === previous.number + 1
}

const carriesOn = (removed: Line[], added: Line[], from: number, to: number) =>
  isNext(removed, from) &&
  isNext(added, to) &&
  removed[from]?.text === added[to]?.text &&
  removed[from - 1]?.text === added[to - 1]?.text

// A block starts at a line of code, so the brackets and blank lines that many places share start none.
const blocksOf = (removed: Line[], added: Line[]): Block[] => {
  const places = Map.groupBy(
    added.map((line, index) => ({ line, index })),
    ({ line }) => line.text,
  )
  return removed.flatMap((line, from) => {
    if (codeCharacters(line.text) === 0) return []
    return (places.get(line.text) ?? []).flatMap(({ line: place, index: to }) => {
      const inside = carriesOn(removed, added, from, to) && codeCharacters(removed[from - 1]?.text ?? '') > 0
      if (inside) return []
      const more = removed
        .slice(from + 1)
        .findIndex((_, offset) => !carriesOn(removed, added, from + 1 + offset, to + 1 + offset))
      return [{ before: line.number, after: place.number, length: more === -1 ? removed.length - from : more + 1 }]
    })
  })
}

const isSubstantial = (removed: Line[], { before, length }: Block) => {
  const code = removed
    .filter(({ number }) => number >= before && number < before + length)
    .map(({ text }) => codeCharacters(text))
    .filter((characters) => characters > 0)
  return code.length >= minCodeLines && code.reduce((sum, characters) => sum + characters, 0) >= minCodeCharacters
}

const overlap = (start: number, other: number, { length }: Block, { length: otherLength }: Block) =>
  start < other + otherLength && other < start + length

// Lines are paired once: of two copies of what was removed, one is new code.
const pairedOnce = (blocks: Block[]) =>
  blocks
    .toSorted((one, other) => other.length - one.length)
    .reduce<Block[]>(
      (kept, block) =>
        kept.some(
          (taken) =>
            overlap(taken.before, block.before, taken, block) || overlap(taken.after, block.after, taken, block),
        )
          ? kept
          : [...kept, block],
      [],
    )

export const movedBlocks = (rows: TextRow[]): MovedLines[] => {
  // A hunk that is a move within itself is hidden whole behind its own bar.
  const lines = hunksOf(rows)
    .filter((hunk) => !isMoveWithinHunk(hunk.map(({ texts }) => texts)))
    .flat()
  const removed = changedLines(lines, 'left')
  const blocks = blocksOf(removed, changedLines(lines, 'right')).filter((block) => isSubstantial(removed, block))
  return pairedOnce(blocks)
    .toSorted((one, other) => one.before - other.before)
    .flatMap(({ before, after, length }) => {
      const out: MovedLines = { side: 'before', start: before, end: before + length - 1, other: `line ${String(after)}` }
      const into: MovedLines = { side: 'after', start: after, end: after + length - 1, other: `line ${String(before)}` }
      return [out, into]
    })
}
