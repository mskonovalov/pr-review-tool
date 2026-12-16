import { formatHunkHeader, type HunkRange } from '../../logic/hunks.ts'
import type { PageFile } from './layout.ts'
import { lineFolds, type LinePart } from '../../logic/linefolds.ts'
import { readDiffRows, type PageDiffRow } from '../input/reader.ts'
import { hunkRowsSelector } from '../selectors.ts'

const barClass = 'prr-line-bar'
const keyAttribute = 'data-prr-lines'

const lineStyle = document.createElement('style')

const barText = (part: LinePart) => {
  if ('deleted' in part) return `… deleted body of ${part.deleted} …`
  if ('description' in part) return `… ${part.description} · ${part.reason} …`
  return part.side === 'after' ? `… moved from ${part.other}, unchanged …` : `… moved to ${part.other} …`
}

const keyWord = (part: LinePart) => {
  if ('description' in part) return 'run'
  return 'deleted' in part ? 'deleted' : 'moved'
}

type Fold = { blockId: string; key: string; first: Element; text: string; rows: number; range: HunkRange }

const barSelector = (key: string) => `tr.${barClass}[${keyAttribute}="${key}"]`

const setBar = (fold: Fold, onExpand: (key: string) => void) => {
  if (fold.first.previousElementSibling?.matches(barSelector(fold.key)) === true) return
  const bar = document.createElement('tr')
  bar.className = barClass
  bar.setAttribute(keyAttribute, fold.key)
  const cell = document.createElement('td')
  cell.colSpan = fold.first.childElementCount
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = fold.text
  button.title = `${String(fold.rows)} ${fold.rows === 1 ? 'line' : 'lines'} hidden · Show`
  button.addEventListener('click', () => {
    onExpand(fold.key)
  })
  cell.append(button)
  bar.append(cell)
  fold.first.before(bar)
}

export const foldableRows = (block: Element): PageDiffRow[] =>
  readDiffRows(block).filter(({ row }) => !row.classList.contains(barClass))

const foldsOf = (file: PageFile, parts: LinePart[], expanded: Set<string>): Fold[] => {
  const rows = foldableRows(file.block)
  return lineFolds(rows, parts).flatMap(({ part, first, rows: size, range }) => {
    const key = `${file.block.id} ${keyWord(part)} ${formatHunkHeader(range)}`
    const row = rows[first]?.row
    return row === undefined || expanded.has(key)
      ? []
      : [{ blockId: file.block.id, key, first: row, text: barText(part), rows: size, range }]
  })
}

export const applyLineFolds = (
  files: PageFile[],
  partsOf: (file: PageFile) => LinePart[],
  expanded: Set<string>,
  onExpand: (key: string) => void,
) => {
  const folds = files.flatMap((file) => foldsOf(file, partsOf(file), expanded))
  const firstRows = new Map(folds.map(({ key, first }) => [key, first]))
  document.querySelectorAll(`tr.${barClass}`).forEach((bar) => {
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
  document.querySelectorAll(`tr.${barClass}`).forEach((bar) => {
    bar.remove()
  })
}
