import { formatHunkHeader } from '../../contract/hunk.ts'
import { readHunks, type PageHunk } from '../page/dom.ts'
import { hunkRowsSelector, selectors } from '../page/selectors.ts'
import type { PageFile } from './layout.ts'

const barClass = 'prr-hunk-bar'
const keyAttribute = 'data-prr-hunk'

const hunkStyle = document.createElement('style')

type Fold = { file: PageFile; hunk: PageHunk; text: string; key: string }

const barSelector = (key: string) => `tr.${barClass}[${keyAttribute}="${key}"]`

const setBar = (fold: Fold, onExpand: (key: string) => void) => {
  const next = fold.hunk.header.nextElementSibling
  const existing = next?.matches(barSelector(fold.key)) === true ? next.querySelector('button') : null
  if (existing !== null) {
    if (existing.textContent !== fold.text) existing.textContent = fold.text
    return
  }
  const bar = document.createElement('tr')
  bar.className = barClass
  bar.setAttribute(keyAttribute, fold.key)
  const cell = document.createElement('td')
  cell.colSpan = 4
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = fold.text
  button.addEventListener('click', () => {
    onExpand(fold.key)
  })
  cell.append(button)
  bar.append(cell)
  fold.hunk.header.after(bar)
}

export const applyHunkFolds = (files: PageFile[], expandedHunks: Set<string>, onExpand: (key: string) => void) => {
  const folds = files.flatMap((file) => {
    const texts = new Map(
      file.bars.flatMap(({ kind, range, text }): [string, string][] =>
        kind === 'hunk' ? [[formatHunkHeader(range), text]] : [],
      ),
    )
    return readHunks(file.block).flatMap((hunk): Fold[] => {
      const text = texts.get(formatHunkHeader(hunk.range))
      const key = `${file.block.id} ${formatHunkHeader(hunk.range)}`
      return text === undefined || expandedHunks.has(key) ? [] : [{ file, hunk, text, key }]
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
