import { removeBanner, showBanner } from './banner.ts'
import { pullRequestKey, type Settings } from './choices.ts'
import { arrange, defaultFocus, type Focus } from './focus.ts'
import { groups, labelsFor, type Choice } from './labels.ts'
import { applyLayout, removeLayout, type PageFile } from './layout.ts'
import { collapseControl, readPage, type ChangedFile } from './reader.ts'
import { observedAttributes } from './selectors.ts'
import { loadChoices, loadSettings, onStoredChange, saveChoice } from './storage.ts'
import { removeToolbar, renderToolbar } from './toolbar.ts'

const recognitionDeadlineMs = 10_000
const settleDelayMs = 250

const messages = {
  unrecognised: "PR review: page layout not recognised. GitHub's default view is shown.",
  virtualized: "PR review: this pull request is too large to group. GitHub's default view is shown.",
}

type PageState = {
  pathname: string
  enteredAt: number
  focus: Focus | undefined
  showAll: boolean
  collapsedByExtension: Set<string>
  collapsedByOthers: Set<string>
  expandedByUser: Set<string>
}

const newPageState = (pathname: string): PageState => ({
  pathname,
  enteredAt: Date.now(),
  focus: undefined,
  showAll: false,
  collapsedByExtension: new Set(),
  collapsedByOthers: new Set(),
  expandedByUser: new Set(),
})

const state = { page: newPageState(''), scheduled: false, running: Promise.resolve() }

const schedule = () => {
  if (state.scheduled) return
  state.scheduled = true
  setTimeout(() => {
    state.scheduled = false
    state.running = state.running.then(update).catch(clearEffects)
  }, settleDelayMs)
}

const handlers = {
  onFocus: (focus: Focus) => {
    state.page.focus = focus
    schedule()
  },
  onShowAll: (showAll: boolean) => {
    state.page.showAll = showAll
    schedule()
  },
}

const restoreCollapses = () => {
  state.page.collapsedByExtension.forEach((blockId) => {
    const control = collapseControl(document.getElementById(blockId))
    if (control?.collapsed === true) control.collapseButton.click()
  })
  state.page.collapsedByExtension.clear()
}

const clearEffects = () => {
  restoreCollapses()
  removeLayout()
  removeToolbar()
}

const reconcileFolds = (files: PageFile[], foldWanted: (file: PageFile) => boolean) => {
  const { collapsedByExtension, collapsedByOthers, expandedByUser } = state.page
  return new Set(
    files.flatMap((file) => {
      const id = file.block.id
      if (file.collapsed && !collapsedByExtension.has(id)) collapsedByOthers.add(id)
      if (!file.collapsed && (collapsedByExtension.has(id) || collapsedByOthers.has(id))) {
        collapsedByExtension.delete(id)
        collapsedByOthers.delete(id)
        expandedByUser.add(id)
      }
      const fold = foldWanted(file) && !expandedByUser.has(id)
      if (fold && !file.collapsed) {
        file.collapseButton.click()
        collapsedByExtension.add(id)
        return [id]
      }
      if (!fold && file.collapsed && collapsedByExtension.has(id)) {
        file.collapseButton.click()
        collapsedByExtension.delete(id)
        return []
      }
      return file.collapsed ? [id] : []
    }),
  )
}

type Stored = { pullRequest: string; choices: Record<string, Choice>; settings: Settings }

const arrangePage = (list: Element, changedFiles: ChangedFile[], { pullRequest, choices, settings }: Stored) => {
  const files = labelsFor(changedFiles, { ...settings, choices })
  const focus = state.page.focus ?? defaultFocus(files)
  const sections = state.page.showAll ? [] : arrange(files, focus)
  const folds = new Set(sections.flatMap((section) => section.entries.flatMap(({ file, fold }) => (fold ? [file.block.id] : []))))
  const collapsed = reconcileFolds(files, (file) => folds.has(file.block.id))
  const firstOrder = -(files.length + sections.length + 1)
  const isFolded = (file: PageFile) => collapsed.has(file.block.id)
  if (state.page.showAll) removeLayout()
  else
    applyLayout(list, sections, firstOrder, isFolded, settings.catalogue, (path, change) => {
      void saveChoice(pullRequest, path, change)
    })
  renderToolbar(
    list,
    {
      focus,
      showAll: state.page.showAll,
      order: firstOrder - 1,
      counts: groups.map((group) => {
        const inGroup = files.filter((file) => file.group === group)
        return { group, files: inGroup.length, folded: inGroup.filter(isFolded).length }
      }),
    },
    handlers,
  )
}

const update = async () => {
  if (location.pathname !== state.page.pathname) {
    clearEffects()
    state.page = newPageState(location.pathname)
    if (pullRequestKey(location.pathname) !== undefined) setTimeout(schedule, recognitionDeadlineMs)
  }
  const pullRequest = pullRequestKey(location.pathname)
  if (pullRequest === undefined) {
    removeBanner()
    return
  }
  const readPathname = location.pathname
  const [page, choices, settings] = await Promise.all([readPage(document), loadChoices(pullRequest), loadSettings()])
  if (location.pathname !== readPathname || (page.kind === 'ready' && !page.list.isConnected)) return
  if (page.kind === 'ready') {
    removeBanner()
    arrangePage(page.list, page.files, { pullRequest, choices, settings })
    return
  }
  clearEffects()
  if (page.kind === 'virtualized') showBanner(messages.virtualized)
  else if (Date.now() - state.page.enteredAt >= recognitionDeadlineMs) showBanner(messages.unrecognised)
}

new MutationObserver(schedule).observe(document.body, {
  childList: true,
  subtree: true,
  attributeFilter: observedAttributes,
})
onStoredChange(schedule)
schedule()
