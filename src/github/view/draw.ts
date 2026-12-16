import type { Focus } from '../../logic/focus.ts'
import { colorRules, type ChosenColors, type Description, type Group } from '../../logic/labels.ts'
import type { Plan } from '../../logic/plan.ts'
import type { ChangedFile } from '../input/reader.ts'
import { removeDiffstat, renderDiffstat } from './diffstat.ts'
import { applyHunkFolds, removeHunkFolds } from './hunkfold.ts'
import { applyLayout, removeLayout, type OnChoice, type PageFile } from './layout.ts'
import { applyLineFolds, removeLineFolds } from './linefold.ts'
import { removeToolbar, renderToolbar, type ToolbarState } from './toolbar.ts'
import { applyTreeView, removeTreeView, type TreeViewHandlers } from './treeview.ts'

export type Drawing = {
  // Nothing is arranged or hidden: the reviewer asked to see all, or the plan is not ready to show.
  plain: boolean
  progress: ToolbarState['progress']
  showAll: boolean
  colors: ChosenColors
  catalogue: Description[]
  treeByCategory: boolean
  toggledCategories: Set<Group>
  expandedHunks: Set<string>
}

export type DrawHandlers = TreeViewHandlers & {
  onFocus: (focus: Focus) => void
  onShowAll: (showAll: boolean) => void
  onChoice: OnChoice
  onExpand: (key: string) => void
}

const colorStyle = document.createElement('style')

const setColors = (chosen: ChosenColors) => {
  const css = colorRules(chosen)
  if (!colorStyle.isConnected) document.head.append(colorStyle)
  if (colorStyle.textContent !== css) colorStyle.textContent = css
}

export const pageFiles = (files: ChangedFile[], plan: Plan): PageFile[] => {
  const planned = new Map(plan.files.map((file) => [file.path, file]))
  return files.flatMap((file) => {
    const entry = planned.get(file.path)
    return entry === undefined ? [] : [{ ...file, ...entry }]
  })
}

export const drawPlan = (list: Element, files: PageFile[], plan: Plan, drawing: Drawing, handlers: DrawHandlers) => {
  const { plain } = drawing
  const onPage = new Map(files.map((file) => [file.path, file]))
  const sections = plan.sections.map(({ heading, entries }) => ({
    heading,
    entries: entries.flatMap(({ file, fold }) => {
      const shown = onPage.get(file.path)
      return shown === undefined ? [] : [{ file: shown, fold }]
    }),
  }))
  setColors(drawing.colors)
  const firstOrder = -(files.length + sections.length + 1)
  if (plain) removeLayout()
  else applyLayout(list, sections, firstOrder, drawing.catalogue, handlers.onChoice)
  if (plain) removeHunkFolds()
  else
    applyHunkFolds(
      files.filter(({ hunks }) => hunks.length > 0),
      drawing.expandedHunks,
      handlers.onExpand,
    )
  if (plain) removeLineFolds()
  else
    applyLineFolds(
      files.filter(({ parts }) => parts.length > 0),
      drawing.expandedHunks,
      handlers.onExpand,
    )
  if (plain) removeTreeView()
  else applyTreeView(files, drawing.treeByCategory, drawing.toggledCategories, handlers)
  if (plain) removeDiffstat()
  else renderDiffstat(plan.linesLeft)
  renderToolbar(
    list,
    {
      focus: plan.focus,
      progress: drawing.progress,
      note: plan.goalNote,
      summary: plan.intentNote,
      decision: plan.decision,
      problem: plan.problem,
      showAll: drawing.showAll,
      order: firstOrder - 1,
      counts: plan.counts,
    },
    handlers,
  )
}

export const clearDrawing = () => {
  removeLayout()
  removeHunkFolds()
  removeLineFolds()
  removeTreeView()
  removeDiffstat()
  removeToolbar()
  colorStyle.remove()
}
