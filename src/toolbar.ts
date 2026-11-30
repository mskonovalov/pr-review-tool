import { focuses, type Focus } from './focus.ts'
import { groupColors, groupName, groups, type Group } from './labels.ts'

export type GroupCount = { group: Group; files: number; folded: number }

export type ToolbarState = { focus: Focus; showAll: boolean; counts: GroupCount[]; order: number }

export type ToolbarHandlers = { onFocus: (focus: Focus) => void; onShowAll: (showAll: boolean) => void }

type ToolbarParts = { root: HTMLElement; select: HTMLSelectElement; showAll: HTMLInputElement; counts: HTMLElement }

const toolbarClass = 'prr-toolbar'

const toolbars = new WeakMap<Element, ToolbarParts>()

const createToolbar = (handlers: ToolbarHandlers) => {
  const toolbar = document.createElement('div')
  toolbar.className = toolbarClass
  const select = document.createElement('select')
  select.append(...focuses.map((focus) => new Option(focus, focus)))
  select.addEventListener('change', () => {
    const focus = focuses.find((candidate) => candidate === select.value)
    if (focus !== undefined) handlers.onFocus(focus)
  })
  const showAll = document.createElement('input')
  showAll.type = 'checkbox'
  showAll.addEventListener('change', () => {
    handlers.onShowAll(showAll.checked)
  })
  const focusLabel = document.createElement('label')
  focusLabel.append('Focus ', select)
  const showAllLabel = document.createElement('label')
  showAllLabel.append(showAll, ' Show all')
  const counts = document.createElement('span')
  counts.className = 'prr-counts'
  toolbar.append(focusLabel, counts, showAllLabel)
  const parts = { root: toolbar, select, showAll, counts }
  toolbars.set(toolbar, parts)
  return parts
}

const countText = ({ group, files, folded }: GroupCount) =>
  `${groupName(group)} ${String(files)}${folded > 0 ? ` (${String(folded)} folded)` : ''}`

const renderCounts = (container: HTMLElement, counts: GroupCount[]) => {
  const wanted = groups.flatMap((group) => {
    const count = counts.find((candidate) => candidate.group === group) ?? { group, files: 0, folded: 0 }
    return count.files > 0 || group === 'infra tests' ? [count] : []
  })
  const text = wanted.map(countText).join('|')
  if (container.dataset.counts === text) return
  container.dataset.counts = text
  container.replaceChildren(
    ...wanted.map((count) => {
      const item = document.createElement('span')
      item.className = count.group === 'infra tests' && count.files > 0 ? 'prr-count prr-flag' : 'prr-count'
      item.style.color = groupColors[count.group]
      item.textContent = countText(count)
      return item
    }),
  )
}

export const renderToolbar = (list: Element, state: ToolbarState, handlers: ToolbarHandlers) => {
  const existing = [...list.children].flatMap((child) => toolbars.get(child) ?? [])[0]
  const parts = existing ?? createToolbar(handlers)
  if (existing === undefined) list.prepend(parts.root)
  parts.root.style.order = String(state.order)
  if (parts.select.value !== state.focus) parts.select.value = state.focus
  parts.showAll.checked = state.showAll
  renderCounts(parts.counts, state.counts)
}

export const removeToolbar = () => {
  document.querySelectorAll(`.${toolbarClass}`).forEach((toolbar) => {
    toolbar.remove()
  })
}
