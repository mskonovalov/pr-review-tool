import type { DeletedBody, MovedLines } from './linefolds.ts'
import { topLevel, unparsedChunk } from './semantic.ts'
import type { ChangeType, SemanticChange } from '../contract/pullrequest.ts'

export type Move = { from: SemanticChange; to: SemanticChange; edited: boolean }

const sharedLinesNeeded = 0.5
const minBodyLines = 2

const namedParts = (changes: SemanticChange[], changeType: ChangeType) =>
  changes.filter(
    (change) =>
      change.changeType === changeType &&
      change.entityType !== topLevel &&
      change.entityType !== unparsedChunk &&
      change.content !== '',
  )

const codeLines = (content: string) =>
  content
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')

const sharedLines = (one: string, other: string) => {
  const lines = codeLines(one)
  const otherLines = codeLines(other)
  return lines.filter((line) => otherLines.includes(line)).length / Math.max(lines.length, otherLines.length)
}

const isSamePartEdited = (from: SemanticChange, to: SemanticChange) =>
  from.name === to.name && from.entityType === to.entityType && sharedLines(from.content, to.content) > sharedLinesNeeded

const pair = (
  deleted: SemanticChange[],
  added: SemanticChange[],
  matches: (from: SemanticChange, to: SemanticChange) => boolean,
  edited: boolean,
) =>
  added.reduce<Move[]>((moves, to) => {
    const from = deleted.find(
      (candidate) => candidate.path !== to.path && !moves.some((move) => move.from === candidate) && matches(candidate, to),
    )
    return from === undefined ? moves : [...moves, { from, to, edited }]
  }, [])

export const pairMoves = (changes: SemanticChange[]): Move[] => {
  const deleted = namedParts(changes, 'deleted')
  const added = namedParts(changes, 'added')
  const unchanged = pair(deleted, added, (from, to) => from.content === to.content, false)
  const edited = pair(
    deleted.filter((change) => !unchanged.some(({ from }) => from === change)),
    added.filter((change) => !unchanged.some(({ to }) => to === change)),
    isSamePartEdited,
    true,
  )
  return [...unchanged, ...edited]
}

export const movedLines = (moves: Move[], path: string): MovedLines[] =>
  moves
    .filter(({ edited }) => !edited)
    .flatMap(({ from, to }) => {
      const out: MovedLines = { side: 'before', start: from.startLine, end: from.endLine, other: to.path }
      const into: MovedLines = { side: 'after', start: to.startLine, end: to.endLine, other: from.path }
      return [...(from.path === path ? [out] : []), ...(to.path === path ? [into] : [])]
    })

const bodyOf = (change: SemanticChange): DeletedBody[] => {
  const lines = change.content.trimEnd().split('\n')
  const opening = lines.findIndex((line) => /[{:]$/.test(line.trimEnd()))
  const closing = /^[\s)}\];,]+$/.test(lines.at(-1) ?? '') ? lines.length - 1 : lines.length
  const whole = lines.length === change.endLine - change.startLine + 1
  return !whole || opening === -1 || closing - opening - 1 < minBodyLines
    ? []
    : [{ side: 'before', start: change.startLine + opening + 1, end: change.startLine + closing - 1, deleted: change.name }]
}

export const deletedBodies = (changes: SemanticChange[], moves: Move[]): DeletedBody[] =>
  namedParts(changes, 'deleted')
    .filter((change) => !moves.some(({ from, edited }) => from === change && !edited))
    .flatMap(bodyOf)
