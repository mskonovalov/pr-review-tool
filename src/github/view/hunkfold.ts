import { formatHunkHeader, type HunkLabel } from '../../logic/hunks.ts'
import type { PageFile } from './layout.ts'
import { readHunks, type PageHunk } from '../input/reader.ts'
import { hunkRowsSelector, selectors } from '../selectors.ts'

const barClass = 'prr-hunk-bar'
const keyAttribute = 'data-prr-hunk'

const hunkStyle = document.createElement('style')

type Fold = { file: PageFile; hunk: PageHunk; label: HunkLabel; key: string }

const barSelector = (key: string) => `tr.${barClass}[${keyAttribute}="${key}"]`

const barText = ({ label, hunk }: Fold) =>
  `${label.description}: ${label.reason} · ${String(hunk.rows)} lines hidden · Show`

const setBar = (fold: Fold, onExpand: (key: string) => void) => {
  const next = fold.hunk.header.nextElementSibling
  const existing = next?.matches(barSelector(fold.key)) === true ? next.querySelector('button') : null
  if (existing !== null) {
    if (existing.textContent !== barText(fold)) existing.textContent = barText(fold)
    return
  }
  const bar = document.createElement('tr')
  bar.className = barClass
  bar.setAttribute(keyAttribute, fold.key)
  const cell = document.createElement('td')
  cell.colSpan = 4
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = barText(fold)
  button.addEventListener('click', () => {
    onExpand(fold.key)
  })
  cell.append(button)
  bar.append(cell)
  fold.hunk.header.after(bar)
}

export const applyHunkFolds = (files: PageFile[], expandedHunks: Set<string>, onExpand: (key: string) => void) => {
  const folds = files.flatMap((file) => {
    const labels = new Map(file.hunks.map((label) => [formatHunkHeader(label.range), label]))
    return readHunks(file.block).flatMap((hunk): Fold[] => {
      const label = labels.get(formatHunkHeader(hunk.range))
      const key = `${file.block.id} ${formatHunkHeader(hunk.range)}`
      return label === undefined || expandedHunks.has(key) ? [] : [{ file, hunk, label, key }]
    })
  })
  const keys = new Set(folds.map(({ key }) => key))
  document.querySelectorAll(`tr.${barClass}`).forEach((bar) => {
    const placed = bar.previousElementSibling?.matches(selectors.hunkHeaderRow) === true
    if (!placed || !keys.has(bar.getAttribute(keyAttribute) ?? '')) bar.remove()
  })
  folds.forEach((fold) => {
    setBar(fold, onExpand)
  })
  const css = folds
    .map(({ file, hunk, key }) => `${hunkRowsSelector(file.block.id, barSelector(key), hunk.range)} { display: none; }`)
    .join('\n')
  if (!hunkStyle.isConnected) document.head.append(hunkStyle)
  if (hunkStyle.textContent !== css) hunkStyle.textContent = css
}

export const removeHunkFolds = () => {
  hunkStyle.remove()
  document.querySelectorAll(`tr.${barClass}`).forEach((bar) => {
    bar.remove()
  })
}
