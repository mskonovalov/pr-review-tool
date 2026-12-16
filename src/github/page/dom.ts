import { parseHunkHeader, type HunkRange, type HunkRow } from '../../contract/hunk.ts'
import type { LineCounts } from '../../contract/pullrequest.ts'
import { collapsedAction, lineBarClass, lineCountsPattern, selectors } from './selectors.ts'

const toCount = (digits: string) => Number(digits.replaceAll(',', ''))

export const parseLineCounts = (text: string): LineCounts | undefined => {
  const match = lineCountsPattern.exec(text.trim())
  return match?.[1] === undefined || match[2] === undefined
    ? undefined
    : { additions: toCount(match[1]), deletions: toCount(match[2]) }
}

export const collapseControl = (block: Element | null) => {
  const button = block?.querySelector(selectors.collapseButton)
  return button instanceof HTMLButtonElement
    ? { collapseButton: button, collapsed: button.dataset.telemetryAction === collapsedAction }
    : undefined
}

export type PageHunk = { header: Element; range: HunkRange; rows: number; lineRows: Element[] }

export const readHunks = (block: Element): PageHunk[] => {
  const table = block.querySelector(selectors.diffTable)
  if (!(table instanceof HTMLTableElement) || table.querySelector(selectors.splitRow) === null) return []
  const rows = [...table.rows]
  const headers = rows.flatMap((row, index) => (row.matches(selectors.hunkHeaderRow) ? [{ row, index }] : []))
  return headers.flatMap(({ row, index }, position) => {
    const range = parseHunkHeader(row.textContent)
    const end = headers[position + 1]?.index ?? rows.length
    const lineRows = rows.slice(index + 1, end).filter((candidate) => candidate.matches(selectors.lineRow))
    return range === undefined ? [] : [{ header: row, range, rows: lineRows.length, lineRows }]
  })
}

const readHunkRow = (row: Element): HunkRow => ({
  left: row.querySelector(selectors.textCell.left)?.textContent,
  right: row.querySelector(selectors.textCell.right)?.textContent,
})

export type PageDiffRow = { row: Element; left: number | undefined; right: number | undefined; texts: HunkRow }

const lineNumberOf = (row: Element, side: 'left' | 'right') => {
  const digits = row.querySelector(selectors.lineNumberCell[side])?.getAttribute('data-line-number') ?? undefined
  return digits === undefined ? undefined : Number(digits)
}

const readDiffRow = (row: Element): PageDiffRow =>
  row.matches(selectors.lineRow)
    ? { row, left: lineNumberOf(row, 'left'), right: lineNumberOf(row, 'right'), texts: readHunkRow(row) }
    : { row, left: undefined, right: undefined, texts: { left: undefined, right: undefined } }

export const readDiffRows = (block: Element): PageDiffRow[] => {
  const table = block.querySelector(selectors.diffTable)
  if (!(table instanceof HTMLTableElement)) return []
  // A row with a line number on both sides is unchanged or changed, and only split view shows which.
  const readable = table.querySelector(selectors.splitRow) !== null || table.querySelector(selectors.twoSidedRow) === null
  return readable ? [...table.rows].map(readDiffRow) : []
}

export const foldableRows = (block: Element): PageDiffRow[] =>
  readDiffRows(block).filter(({ row }) => !row.classList.contains(lineBarClass))

// The counter is the element around the hidden text that spells the counts out.
export const readPullRequestCounter = (root: Document) =>
  [...root.querySelectorAll(selectors.pullRequestLineCounts)].flatMap((spelled) => {
    const counts = parseLineCounts(spelled.textContent)
    return counts === undefined || spelled.parentElement === null ? [] : [{ counter: spelled.parentElement, counts }]
  })[0]
