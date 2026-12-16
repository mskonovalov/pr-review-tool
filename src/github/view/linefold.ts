import { formatHunkHeader, type HunkRange } from '../../contract/hunk.ts'
import { foldableRows, type PageDiffRow } from '../page/dom.ts'
import { hunkRowsSelector, lineBarClass } from '../page/selectors.ts'
import type { PageFile } from './layout.ts'

const keyAttribute = 'data-prr-lines'

const lineStyle = document.createElement('style')

type Fold = { blockId: string; key: string; first: Element; text: string; title: string; range: HunkRange }

const barSelector = (key: string) => `tr.${lineBarClass}[${keyAttribute}="${key}"]`

const setBar = (fold: Fold, onExpand: (key: string) => void) => {
  if (fold.first.previousElementSibling?.matches(barSelector(fold.key)) === true) return
  const bar = document.createElement('tr')
  bar.className = lineBarClass
  bar.setAttribute(keyAttribute, fold.key)
  const cell = document.createElement('td')
  cell.colSpan = fold.first.childElementCount
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = fold.text
  button.title = fold.title
  button.addEventListener('click', () => {
    onExpand(fold.key)
  })
  cell.append(button)
  bar.append(cell)
  fold.first.before(bar)
}

const isWithin = (line: number | undefined, start: number, length: number) =>
  line !== undefined && line >= start && line < start + length

// Line numbers only grow down a diff, so the first row with a line of the range is the first row the bar hides.
const firstRow = (rows: PageDiffRow[], { oldStart, oldLength, newStart, newLength }: HunkRange) =>
  rows.find(({ left, right }) => isWithin(left, oldStart, oldLength) || isWithin(right, newStart, newLength))?.row

const foldsOf = (file: PageFile, expanded: Set<string>): Fold[] => {
  const rows = foldableRows(file.block)
  return file.bars.flatMap(({ kind, range, text, title }) => {
    const key = `${file.block.id} ${kind} ${formatHunkHeader(range)}`
    const first = kind === 'hunk' ? undefined : firstRow(rows, range)
    return first === undefined || expanded.has(key) ? [] : [{ blockId: file.block.id, key, first, text, title, range }]
  })
}

export const applyLineFolds = (files: PageFile[], expanded: Set<string>, onExpand: (key: string) => void) => {
  const folds = files.flatMap((file) => foldsOf(file, expanded))
  const firstRows = new Map(folds.map(({ key, first }) => [key, first]))
  document.querySelectorAll(`tr.${lineBarClass}`).forEach((bar) => {
    const first = firstRows.get(bar.getAttribute(keyAttribute) ?? '')
    if (first === undefined || bar.nextElementSibling !== first) bar.remove()
  })
  folds.forEach((fold) => {
    setBar(fold, onExpand)
  })
  const css = folds
    .map(({ blockId, key, range }) => `${hunkRowsSelector(blockId, barSelector(key), range)} { display: none; }`)
    .join('\n')
  if (!lineStyle.isConnected) document.head.append(lineStyle)
  if (lineStyle.textContent !== css) lineStyle.textContent = css
}

export const removeLineFolds = () => {
  lineStyle.remove()
  document.querySelectorAll(`tr.${lineBarClass}`).forEach((bar) => {
    bar.remove()
  })
}
