import { formatHunkHeader, type HunkRange } from './hunks.ts'
import type { PageFile } from './layout.ts'
import { lineFolds, type FoldKind, type LineKinds, type LinePart } from './linefolds.ts'
import { readDiffRows, type PageDiffRow } from './reader.ts'
import { hunkRowsSelector } from './selectors.ts'

const barClass = 'prr-line-bar'
const keyAttribute = 'data-prr-lines'

const lineStyle = document.createElement('style')

const barTexts = {
  imports: '… changed imports …',
  comments: '… comment changed …',
}

const barText = (kind: FoldKind) => {
  if (typeof kind === 'string') return barTexts[kind]
  if ('deleted' in kind) return `… deleted body of ${kind.deleted} …`
  if ('description' in kind) return `… ${kind.description} · ${kind.reason} …`
  return kind.side === 'after' ? `… moved from ${kind.other}, unchanged …` : `… moved to ${kind.other} …`
}

const keyWord = (kind: FoldKind) => {
  if (typeof kind === 'string') return kind
  if ('description' in kind) return 'run'
  return 'deleted' in kind ? 'deleted' : 'moved'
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

const foldsOf = (file: PageFile, kinds: LineKinds, parts: LinePart[], expanded: Set<string>): Fold[] => {
  const rows = foldableRows(file.block)
  return lineFolds(rows, kinds, parts).flatMap(({ kind, first, rows: size, range }) => {
    const key = `${file.block.id} ${keyWord(kind)} ${formatHunkHeader(range)}`
    const row = rows[first]?.row
    return row === undefined || expanded.has(key)
      ? []
      : [{ blockId: file.block.id, key, first: row, text: barText(kind), rows: size, range }]
  })
}

export const applyLineFolds = (
  files: PageFile[],
  kindsOf: (file: PageFile) => LineKinds | undefined,
  partsOf: (file: PageFile) => LinePart[],
  expanded: Set<string>,
  onExpand: (key: string) => void,
) => {
  const folds = files.flatMap((file) => {
    const kinds = kindsOf(file)
    return kinds === undefined ? [] : foldsOf(file, kinds, partsOf(file), expanded)
  })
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
