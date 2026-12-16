import { collapseControl, type ChangedFile } from '../input/reader.ts'
import type { PageFile } from './layout.ts'

export type Folds = {
  collapsedByExtension: Set<string>
  collapsedByOthers: Set<string>
  expandedByUser: Set<string>
  awaitedCollapsed: Map<string, boolean>
}

export const newFolds = (): Folds => ({
  collapsedByExtension: new Set(),
  collapsedByOthers: new Set(),
  expandedByUser: new Set(),
  awaitedCollapsed: new Map(),
})

// GitHub shows a click on its collapse control only after a delay, so until then the state read is not the reviewer's doing.
const isAwaited = (folds: Folds, file: ChangedFile) => {
  const awaited = folds.awaitedCollapsed.get(file.block.id)
  return awaited !== undefined && awaited !== file.collapsed
}

export const observeFolds = (folds: Folds, files: ChangedFile[]) => {
  const { collapsedByExtension, collapsedByOthers, expandedByUser, awaitedCollapsed } = folds
  files.forEach((file) => {
    const id = file.block.id
    if (isAwaited(folds, file)) return
    awaitedCollapsed.delete(id)
    if (file.collapsed && !collapsedByExtension.has(id)) collapsedByOthers.add(id)
    if (!file.collapsed && (collapsedByExtension.has(id) || collapsedByOthers.has(id))) {
      collapsedByExtension.delete(id)
      collapsedByOthers.delete(id)
      expandedByUser.add(id)
    }
  })
  const isCollapsed = (file: ChangedFile) => awaitedCollapsed.get(file.block.id) ?? file.collapsed
  return {
    opened: new Set(files.flatMap(({ path, block }) => (expandedByUser.has(block.id) ? [path] : []))),
    closed: new Set(
      files.flatMap((file) => (isCollapsed(file) && !collapsedByExtension.has(file.block.id) ? [file.path] : [])),
    ),
  }
}

export const applyFolds = (folds: Folds, files: PageFile[]) => {
  const { collapsedByExtension, awaitedCollapsed } = folds
  files.forEach((file) => {
    const id = file.block.id
    if (isAwaited(folds, file)) return
    // GitHub ignores a click on the collapse control of a file whose diff it has not loaded yet.
    if (file.fold && !file.collapsed && file.loaded) {
      file.collapseButton.click()
      collapsedByExtension.add(id)
      awaitedCollapsed.set(id, true)
    } else if (!file.fold && file.collapsed && collapsedByExtension.has(id)) {
      file.collapseButton.click()
      collapsedByExtension.delete(id)
      awaitedCollapsed.set(id, false)
    }
  })
}

export const restoreFolds = (folds: Folds) => {
  folds.collapsedByExtension.forEach((blockId) => {
    const control = collapseControl(document.getElementById(blockId))
    if (control?.collapsed === true) control.collapseButton.click()
  })
  folds.collapsedByExtension.clear()
}
