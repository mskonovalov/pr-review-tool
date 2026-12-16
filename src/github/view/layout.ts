import type { Section } from '../../logic/focus.ts'
import { groupColor, groupName, groups, priorities, type Choice, type Description, type FileLabels } from '../../logic/labels.ts'
import type { ChangedFile } from '../input/reader.ts'
import { fileHeaderSelector, fileWrapperSelector, treeFileSelector } from '../selectors.ts'
import type { ChangeItem } from '../../logic/semantic.ts'

export type PageFile = ChangedFile & FileLabels

const headingClass = 'prr-heading'
const controlsClass = 'prr-labels'
const changesClass = 'prr-changes'

type Placed = { heading: string; order: number } | { file: PageFile; order: number }

const place = (sections: Section<PageFile>[], firstOrder: number): Placed[] =>
  sections
    .flatMap((section): ({ heading: string } | { file: PageFile })[] => [
      { heading: `${section.heading} (${String(section.entries.length)})` },
      ...section.entries.map(({ file }) => ({ file })),
    ])
    .map((item, index) => ({ ...item, order: firstOrder + index }))

const orderStyle = document.createElement('style')

const fileRules = (file: PageFile, order: number, folded: boolean) => {
  const color = groupColor(file.group)
  const treeFile = treeFileSelector(file.path)
  return [
    `${fileWrapperSelector(file.block.id)} { order: ${String(order)}; }`,
    `[id="${file.block.id}"] .${controlsClass} { border-left: 3px solid ${color}; }`,
    `${treeFile} { box-shadow: inset 3px 0 0 ${color}; }`,
    // GitHub sets the colour of both links with !important.
    `${treeFile} a, ${fileHeaderSelector(file.block.id)} h3 a { color: ${color} !important; font-weight: ${file.priority === 'review' ? '600' : '400'}; }`,
    ...(file.priority === 'skim' ? [`${treeFile} { opacity: 0.45; }`] : []),
    ...(folded ? [`${fileHeaderSelector(file.block.id)} { opacity: 0.5; }`] : []),
  ]
}

const setFileStyles = (placed: Placed[], isFolded: (file: PageFile) => boolean) => {
  const css = placed
    .flatMap((item) => ('file' in item ? fileRules(item.file, item.order, isFolded(item.file)) : []))
    .join('\n')
  if (!orderStyle.isConnected) document.head.append(orderStyle)
  if (orderStyle.textContent !== css) orderStyle.textContent = css
}

const setHeadings = (list: Element, placed: Placed[]) => {
  const wanted = placed.flatMap((item) => ('heading' in item ? [{ text: item.heading, order: String(item.order) }] : []))
  const existing = [...list.children].flatMap((child) =>
    child instanceof HTMLElement && child.classList.contains(headingClass) ? [child] : [],
  )
  const unchanged =
    existing.length === wanted.length &&
    existing.every(
      (heading, index) => heading.textContent === wanted[index]?.text && heading.style.order === wanted[index].order,
    )
  if (unchanged) return
  existing.forEach((heading) => {
    heading.remove()
  })
  list.prepend(
    ...wanted.map(({ text, order }) => {
      const heading = document.createElement('div')
      heading.className = headingClass
      heading.style.order = order
      heading.textContent = text
      return heading
    }),
  )
}

export type OnChoice = (path: string, change: Choice) => void

type Controls = {
  group: HTMLSelectElement
  description: HTMLSelectElement
  priority: HTMLSelectElement
  lines: HTMLElement
  reason: HTMLElement
  changes: HTMLElement
}

const controls = new WeakMap<Element, Controls>()

const setChanges = (list: HTMLElement, items: ChangeItem[]) => {
  const signature = items.map(({ kind, text, title }) => `${kind}|${text}|${title}`).join('\n')
  if (list.dataset.changes === signature) return
  list.dataset.changes = signature
  list.replaceChildren(
    ...items.map(({ kind, text, title }) => {
      const item = document.createElement('span')
      item.className = `prr-change prr-change-${kind}`
      item.textContent = text
      item.title = title
      return item
    }),
  )
}

const setOptions = (select: HTMLSelectElement, options: { value: string; label: string }[]) => {
  const signature = options.map(({ value, label }) => `${value}=${label}`).join('|')
  if (select.dataset.options === signature) return
  select.dataset.options = signature
  select.replaceChildren(...options.map(({ value, label }) => new Option(label, value)))
}

const createControls = (file: PageFile, onChoice: OnChoice): Controls => {
  const root = document.createElement('div')
  root.className = controlsClass
  const group = document.createElement('select')
  group.title = 'Group'
  setOptions(
    group,
    groups.map((value) => ({ value, label: groupName(value) })),
  )
  group.addEventListener('change', () => {
    const chosen = groups.find((candidate) => candidate === group.value)
    if (chosen !== undefined) onChoice(file.path, { group: chosen })
  })
  const description = document.createElement('select')
  description.title = 'Description'
  description.addEventListener('change', () => {
    onChoice(file.path, { description: description.value })
  })
  const priority = document.createElement('select')
  priority.title = 'Priority'
  setOptions(
    priority,
    priorities.map((value) => ({ value, label: value })),
  )
  priority.addEventListener('change', () => {
    const chosen = priorities.find((candidate) => candidate === priority.value)
    if (chosen !== undefined) onChoice(file.path, { priority: chosen })
  })
  const lines = document.createElement('span')
  const reason = document.createElement('span')
  const changes = document.createElement('div')
  changes.className = changesClass
  root.append(group, description, priority, lines, reason, changes)
  const parts = { group, description, priority, lines, reason, changes }
  controls.set(root, parts)
  file.header.append(root)
  return parts
}

const setControls = (
  file: PageFile,
  folded: boolean,
  catalogue: Description[],
  changes: ChangeItem[],
  reason: string,
  onChoice: OnChoice,
) => {
  const last = file.header.lastElementChild
  const parts = (last === null ? undefined : controls.get(last)) ?? createControls(file, onChoice)
  setOptions(parts.description, [
    { value: '', label: 'no description' },
    ...catalogue.map(({ label }) => ({ value: label, label })),
  ])
  parts.group.value = file.group
  parts.description.value = file.description?.label ?? ''
  parts.priority.value = file.priority
  const lines = folded ? `+${String(file.additions)} −${String(file.deletions)}` : ''
  if (parts.lines.textContent !== lines) parts.lines.textContent = lines
  if (parts.reason.textContent !== reason) parts.reason.textContent = reason
  setChanges(parts.changes, changes)
}

export const applyLayout = (
  list: Element,
  sections: Section<PageFile>[],
  firstOrder: number,
  isFolded: (file: PageFile) => boolean,
  catalogue: Description[],
  changesOf: (file: PageFile) => ChangeItem[],
  reasonOf: (file: PageFile) => string,
  onChoice: OnChoice,
) => {
  const placed = place(sections, firstOrder)
  setFileStyles(placed, isFolded)
  setHeadings(list, placed)
  placed.forEach((item) => {
    if ('file' in item)
      setControls(item.file, isFolded(item.file), catalogue, changesOf(item.file), reasonOf(item.file), onChoice)
  })
}

export const removeLayout = () => {
  orderStyle.remove()
  document.querySelectorAll(`.${headingClass}, .${controlsClass}`).forEach((element) => {
    element.remove()
  })
}
