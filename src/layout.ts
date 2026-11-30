import type { Section } from './focus.ts'
import type { FileLabels } from './labels.ts'
import type { ChangedFile } from './reader.ts'
import { fileWrapperSelector } from './selectors.ts'

export type PageFile = ChangedFile & FileLabels

const styleId = 'prr-order'
const headingClass = 'prr-heading'
const badgeClass = 'prr-badge'

const groupNames: Record<FileLabels['group'], string> = {
  infra: 'Infra',
  'infra tests': 'Infra tests',
  production: 'Production',
  'e2e/integration tests': 'E2E / integration tests',
  'unit tests': 'Unit tests',
  docs: 'Docs',
  generated: 'Generated',
}

export const groupName = (group: FileLabels['group']) => groupNames[group]

type Placed = { heading: string; order: number } | { file: PageFile; order: number }

const place = (sections: Section<PageFile>[], firstOrder: number): Placed[] =>
  sections
    .flatMap((section): ({ heading: string } | { file: PageFile })[] => [
      { heading: `${section.heading} (${String(section.entries.length)})` },
      ...section.entries.map(({ file }) => ({ file })),
    ])
    .map((item, index) => ({ ...item, order: firstOrder + index }))

const orderStyle = () => {
  const existing = document.getElementById(styleId)
  if (existing !== null) return existing
  const style = document.createElement('style')
  style.id = styleId
  document.head.append(style)
  return style
}

const setOrder = (placed: Placed[]) => {
  const css = placed
    .flatMap((item) =>
      'file' in item ? [`${fileWrapperSelector(item.file.block.id)} { order: ${String(item.order)}; }`] : [],
    )
    .join('\n')
  const style = orderStyle()
  if (style.textContent !== css) style.textContent = css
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

const badgeText = (file: PageFile, folded: boolean) =>
  [
    groupName(file.group),
    file.description?.label,
    folded ? `+${String(file.additions)} −${String(file.deletions)}` : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(' · ')

const setBadge = (file: PageFile, folded: boolean) => {
  const text = badgeText(file, folded)
  const next = file.heading.nextElementSibling
  if (next?.classList.contains(badgeClass) === true) {
    if (next.textContent !== text) next.textContent = text
    return
  }
  const badge = document.createElement('span')
  badge.className = badgeClass
  badge.textContent = text
  file.heading.after(badge)
}

export const applyLayout = (
  list: Element,
  sections: Section<PageFile>[],
  firstOrder: number,
  isFolded: (file: PageFile) => boolean,
) => {
  const placed = place(sections, firstOrder)
  setOrder(placed)
  setHeadings(list, placed)
  placed.forEach((item) => {
    if ('file' in item) setBadge(item.file, isFolded(item.file))
  })
}

export const removeLayout = () => {
  document.getElementById(styleId)?.remove()
  document.querySelectorAll(`.${headingClass}, .${badgeClass}`).forEach((element) => {
    element.remove()
  })
}
