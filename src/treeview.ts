import { categories, type Category } from './categories.ts'
import { groupColors, groupName, type Group } from './labels.ts'
import type { PageFile } from './layout.ts'
import type { FileStatus } from './reader.ts'
import { selectors } from './selectors.ts'

export type TreeViewHandlers = { onByCategory: (byCategory: boolean) => void; onToggle: (group: Group) => void }

const switchClass = 'prr-tree-switch'
const viewClass = 'prr-tree'

const hideTreeStyle = document.createElement('style')
hideTreeStyle.textContent = `${selectors.fileTree} { display: none; }`

const statusMarks: Record<FileStatus, string> = { added: '+', modified: '', renamed: '→', removed: '−' }

const switches = new WeakMap<Element, HTMLInputElement>()

const createSwitch = (tree: Element, handlers: TreeViewHandlers) => {
  const label = document.createElement('label')
  label.className = switchClass
  const checkbox = document.createElement('input')
  checkbox.type = 'checkbox'
  checkbox.addEventListener('change', () => {
    handlers.onByCategory(checkbox.checked)
  })
  label.append(checkbox, ' Group by category')
  switches.set(label, checkbox)
  tree.before(label)
  return checkbox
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
  name.style.color = groupColors[file.group]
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
  heading.style.color = groupColors[group]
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
  const previous = tree.previousElementSibling
  const checkbox = (previous === null ? undefined : switches.get(previous)) ?? createSwitch(tree, handlers)
  checkbox.checked = byCategory
  if (!byCategory) {
    removeCategories()
    return
  }
  setCategories(tree, categories(files, toggled), handlers)
  if (!hideTreeStyle.isConnected) document.head.append(hideTreeStyle)
}

export const removeTreeView = () => {
  removeCategories()
  document.querySelectorAll(`.${switchClass}`).forEach((label) => {
    label.remove()
  })
}
