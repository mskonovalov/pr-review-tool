import { categories, type Category } from './categories.ts'
import { groupColor } from './colors.ts'
import { groupName, type Group } from '../../contract/vocabulary.ts'
import type { PageFile } from './layout.ts'
import type { FileStatus } from '../../contract/pullrequest.ts'
import { selectors } from '../page/selectors.ts'

export type TreeViewHandlers = { onByCategory: (byCategory: boolean) => void; onToggle: (group: Group) => void }

const switchClass = 'prr-tree-switch'
const viewClass = 'prr-tree'

const hideTreeStyle = document.createElement('style')
hideTreeStyle.textContent = `${selectors.fileTree} { display: none; }`

const statusMarks: Record<FileStatus, string> = { added: '+', modified: '', renamed: '→', removed: '−' }

const pressed = 'aria-pressed'
const svg = 'http://www.w3.org/2000/svg'
const groupedListIcon = 'M1 2.5h9V4H1zM4 6h11v1.5H4zM4 9.5h11V11H4zM1 13h9v1.5H1z'

const createSwitch = (filter: Element, handlers: TreeViewHandlers) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = switchClass
  const icon = document.createElementNS(svg, 'svg')
  icon.setAttribute('viewBox', '0 0 16 16')
  icon.setAttribute('width', '16')
  icon.setAttribute('height', '16')
  icon.setAttribute('fill', 'currentColor')
  const shape = document.createElementNS(svg, 'path')
  shape.setAttribute('d', groupedListIcon)
  icon.append(shape)
  button.append(icon)
  button.addEventListener('click', () => {
    handlers.onByCategory(button.getAttribute(pressed) !== 'true')
  })
  filter.append(button)
  return button
}

const setSwitch = (byCategory: boolean, handlers: TreeViewHandlers) => {
  const filter = document.querySelector(selectors.treeFilter)
  if (filter === null) return
  const button = filter.querySelector(`.${switchClass}`) ?? createSwitch(filter, handlers)
  button.setAttribute(pressed, String(byCategory))
  button.setAttribute('title', byCategory ? 'Show files as a tree' : 'Group files by category')
}

const fileLink = (file: PageFile) => {
  const link = document.createElement('a')
  link.className = file.priority === 'skim' ? 'prr-tree-file prr-tree-skim' : 'prr-tree-file'
  link.href = `#${file.block.id}`
  link.title = file.path
  const mark = document.createElement('span')
  mark.className = 'prr-tree-mark'
  mark.textContent = statusMarks[file.status]
  const cut = file.path.lastIndexOf('/') + 1
  const name = document.createElement('span')
  name.style.color = groupColor(file.group)
  name.style.fontWeight = file.priority === 'review' ? '600' : '400'
  name.textContent = file.path.slice(cut)
  const folder = document.createElement('span')
  folder.className = 'prr-tree-folder'
  folder.textContent = file.path.slice(0, cut)
  link.append(mark, name, folder)
  return link
}

const categoryNodes = ({ group, files, open }: Category<PageFile>, handlers: TreeViewHandlers) => {
  const heading = document.createElement('button')
  heading.type = 'button'
  heading.className = 'prr-tree-heading'
  heading.style.color = groupColor(group)
  heading.textContent = `${open ? '▾' : '▸'} ${groupName(group)} (${String(files.length)})`
  heading.addEventListener('click', () => {
    handlers.onToggle(group)
  })
  return [heading, ...(open ? files.map(fileLink) : [])]
}

const setCategories = (tree: Element, shown: Category<PageFile>[], handlers: TreeViewHandlers) => {
  const next = tree.nextElementSibling
  const existing = next instanceof HTMLElement && next.classList.contains(viewClass) ? next : undefined
  const signature = shown
    .map(({ group, files, open }) =>
      [group, String(open), ...files.map((file) => `${file.path} ${file.status} ${file.priority}`)].join('|'),
    )
    .join('\n')
  if (existing?.dataset.files === signature) return
  const view = existing ?? document.createElement('div')
  view.className = viewClass
  view.dataset.files = signature
  view.replaceChildren(...shown.flatMap((category) => categoryNodes(category, handlers)))
  if (existing === undefined) tree.after(view)
}

const removeCategories = () => {
  hideTreeStyle.remove()
  document.querySelectorAll(`.${viewClass}`).forEach((view) => {
    view.remove()
  })
}

export const applyTreeView = (
  files: PageFile[],
  byCategory: boolean,
  toggled: Set<Group>,
  handlers: TreeViewHandlers,
) => {
  const tree = document.querySelector(selectors.fileTree)
  if (tree === null) return
  setSwitch(byCategory, handlers)
  if (!byCategory) {
    removeCategories()
    return
  }
  setCategories(tree, categories(files, toggled), handlers)
  if (!hideTreeStyle.isConnected) document.head.append(hideTreeStyle)
}

export const removeTreeView = () => {
  removeCategories()
  document.querySelectorAll(`.${switchClass}`).forEach((button) => {
    button.remove()
  })
}
