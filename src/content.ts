import { removeBanner, removeSignInPrompt, showBanner, showSignInPrompt } from './banner.ts'
import { readChanges, type FileChanges } from './changes.ts'
import { pullRequestKey, readJson, type Settings } from './choices.ts'
import { arrange, defaultFocus, type Focus } from './focus.ts'
import { applyHunkFolds, removeHunkFolds } from './hunkfold.ts'
import type { Comparison, HunkLabels } from './hunks.ts'
import { goalNote, goalRequest, jevPath, parseGoal, trustedFocus } from './jev.ts'
import { colorRules, groups, labelsFor, type Choice, type ChosenColors, type Group } from './labels.ts'
import { applyLayout, removeLayout, type PageFile } from './layout.ts'
import { applyLineFolds, removeLineFolds } from './linefold.ts'
import type { LineKinds } from './linefolds.ts'
import { movedLines, pairMoves, type Move } from './moves.ts'
import {
  collapseControl,
  readCommitRange,
  readComparison,
  readDescription,
  readPage,
  readPageCopy,
  readTitle,
  type ChangedFile,
} from './reader.ts'
import { observedAttributes } from './selectors.ts'
import { describeChanges, isParsed, type ChangeItem, type CommitRange, type SemanticChange } from './semantic.ts'
import { callGateway, isSignedIn, signInThroughWorker } from './signin.ts'
import {
  loadChoices,
  loadHunkLabels,
  loadSettings,
  loadTreeByCategory,
  onStoredChange,
  saveChoice,
  saveTreeByCategory,
} from './storage.ts'
import { removeToolbar, renderToolbar } from './toolbar.ts'
import { applyTreeView, removeTreeView } from './treeview.ts'

const recognitionDeadlineMs = 10_000
const settleDelayMs = 250
const filesReadTogether = 8

const signInPrompt = 'Sign in to the LLM provider for all features.'

const messages = {
  unrecognised: "PR review: page layout not recognised. GitHub's default view is shown.",
  virtualized: "PR review: this pull request is too large to group. GitHub's default view is shown.",
}

type Commits = { comparison: Comparison | undefined; range: CommitRange | undefined }

type PageState = {
  pathname: string
  enteredAt: number
  focus: Focus | undefined
  showAll: boolean
  collapsedByExtension: Set<string>
  collapsedByOthers: Set<string>
  expandedByUser: Set<string>
  awaitedCollapsed: Map<string, boolean>
  expandedHunks: Set<string>
  toggledCategories: Set<Group>
  changesRequested: Set<string>
  semanticChanges: Map<string, SemanticChange[]>
  moves: Move[]
  changes: Map<string, ChangeItem[]>
  lineKinds: Map<string, LineKinds>
  signedInRequested: boolean
  signedIn: boolean | undefined
  signInNote: string
  signInDismissed: boolean
  goalRequested: boolean
  goal: Focus | undefined
  goalNote: string
  commitsRequested: boolean
  commits: Commits
}

const newPageState = (pathname: string): PageState => ({
  pathname,
  enteredAt: Date.now(),
  focus: undefined,
  showAll: false,
  collapsedByExtension: new Set(),
  collapsedByOthers: new Set(),
  expandedByUser: new Set(),
  awaitedCollapsed: new Map(),
  expandedHunks: new Set(),
  toggledCategories: new Set(),
  changesRequested: new Set(),
  semanticChanges: new Map(),
  moves: [],
  changes: new Map(),
  lineKinds: new Map(),
  signedInRequested: false,
  signedIn: undefined,
  signInNote: signInPrompt,
  signInDismissed: false,
  goalRequested: false,
  goal: undefined,
  goalNote: '',
  commitsRequested: false,
  commits: { comparison: undefined, range: undefined },
})

const documentPathname = location.pathname

const state = { page: newPageState(''), navigatedInPage: false, scheduled: false, running: Promise.resolve() }

const schedule = () => {
  if (state.scheduled) return
  state.scheduled = true
  setTimeout(() => {
    state.scheduled = false
    state.running = state.running.then(update).catch(clearEffects)
  }, settleDelayMs)
}

const signInFromPrompt = async (page: PageState) => {
  page.signInNote = 'Finish the sign-in in the tab that opened.'
  schedule()
  try {
    await signInThroughWorker()
    page.signedIn = true
  } catch (error) {
    page.signInNote = `Not signed in: ${error instanceof Error ? error.message : String(error)}`
  }
  if (page === state.page) schedule()
}

const signInHandlers = {
  onSignIn: () => {
    void signInFromPrompt(state.page)
  },
  onDismiss: () => {
    state.page.signInDismissed = true
    schedule()
  },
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

const treeViewHandlers = {
  onByCategory: (byCategory: boolean) => {
    void saveTreeByCategory(byCategory)
  },
  onToggle: (group: Group) => {
    const toggled = state.page.toggledCategories
    if (!toggled.delete(group)) toggled.add(group)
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

const colorStyle = document.createElement('style')

const setColors = (chosen: ChosenColors) => {
  const css = colorRules(chosen)
  if (!colorStyle.isConnected) document.head.append(colorStyle)
  if (colorStyle.textContent !== css) colorStyle.textContent = css
}

const clearEffects = () => {
  restoreCollapses()
  removeLayout()
  removeHunkFolds()
  removeLineFolds()
  removeTreeView()
  removeToolbar()
  removeSignInPrompt()
  colorStyle.remove()
}

const reconcileFolds = (files: PageFile[], foldWanted: (file: PageFile) => boolean) => {
  const { collapsedByExtension, collapsedByOthers, expandedByUser, awaitedCollapsed } = state.page
  return new Set(
    files.flatMap((file) => {
      const id = file.block.id
      const awaited = awaitedCollapsed.get(id)
      // GitHub shows a click on its collapse control only after a delay, so until then the state read is not the reviewer's doing.
      if (awaited !== undefined && awaited !== file.collapsed) return awaited ? [id] : []
      awaitedCollapsed.delete(id)
      if (file.collapsed && !collapsedByExtension.has(id)) collapsedByOthers.add(id)
      if (!file.collapsed && (collapsedByExtension.has(id) || collapsedByOthers.has(id))) {
        collapsedByExtension.delete(id)
        collapsedByOthers.delete(id)
        expandedByUser.add(id)
      }
      const fold = foldWanted(file) && !expandedByUser.has(id)
      // GitHub ignores a click on the collapse control of a file whose diff it has not loaded yet.
      if (fold && !file.collapsed && file.loaded) {
        file.collapseButton.click()
        collapsedByExtension.add(id)
        awaitedCollapsed.set(id, true)
        return [id]
      }
      if (!fold && file.collapsed && collapsedByExtension.has(id)) {
        file.collapseButton.click()
        collapsedByExtension.delete(id)
        awaitedCollapsed.set(id, false)
        return []
      }
      return file.collapsed ? [id] : []
    }),
  )
}

type Stored = {
  pullRequest: string
  choices: Record<string, Choice>
  settings: Settings
  hunkLabels: HunkLabels | undefined
  treeByCategory: boolean
  comparison: Comparison | undefined
  range: CommitRange | undefined
}

const expandHunk = (key: string) => {
  state.page.expandedHunks.add(key)
  schedule()
}

const storeChanges = (page: PageState, { changes, lineKinds }: FileChanges) => {
  changes.forEach((list, path) => {
    page.semanticChanges.set(path, list)
  })
  lineKinds.forEach((kinds, path) => {
    page.lineKinds.set(path, kinds)
  })
  page.moves = pairMoves([...page.semanticChanges.values()].flat())
  page.changes = new Map([...page.semanticChanges].map(([path, list]) => [path, describeChanges(list, page.moves)]))
  if (page === state.page) schedule()
}

const readInTurn = async (page: PageState, pullRequest: string, range: CommitRange, files: PageFile[]) => {
  const starts = Array.from({ length: Math.ceil(files.length / filesReadTogether) }, (_, index) => index * filesReadTogether)
  for (const start of starts)
    storeChanges(page, await readChanges(pullRequest, range, files.slice(start, start + filesReadTogether)))
}

const requestChanges = (pullRequest: string, range: CommitRange, files: PageFile[]) => {
  const page = state.page
  const wanted = files.filter((file) => isParsed(file.path) && !page.changesRequested.has(file.path))
  if (wanted.length === 0) return
  wanted.forEach((file) => {
    page.changesRequested.add(file.path)
  })
  void readInTurn(page, pullRequest, range, wanted)
}

const requestSignedIn = () => {
  const page = state.page
  if (page.signedInRequested) return
  page.signedInRequested = true
  void isSignedIn().then((signedIn) => {
    page.signedIn = signedIn
    if (page === state.page) schedule()
  })
}

const askJevForGoal = async (page: PageState, pullRequest: string, files: PageFile[]) => {
  try {
    const description = readDescription(await readPageCopy(pullRequest))
    const request = goalRequest(readTitle(document), description, files, page.changes)
    const answer = await callGateway({ path: jevPath, method: 'POST', body: JSON.stringify(request) })
    const goal = parseGoal(readJson(answer.body))
    if (goal === undefined) throw new Error(`HTTP ${String(answer.status)}`)
    page.goal = trustedFocus(goal)
    page.goalNote = goalNote(goal)
  } catch (error) {
    page.goalNote = `Jev: ${error instanceof Error ? error.message : String(error)}`
  }
  if (page === state.page) schedule()
}

const requestGoal = (pullRequest: string, files: PageFile[]) => {
  const page = state.page
  const changesRead = files.every((file) => !isParsed(file.path) || page.semanticChanges.has(file.path))
  if (page.goalRequested || !changesRead) return
  page.goalRequested = true
  void askJevForGoal(page, pullRequest, files)
}

const arrangePage = (
  list: Element,
  changedFiles: ChangedFile[],
  { pullRequest, choices, settings, hunkLabels, treeByCategory, comparison, range }: Stored,
) => {
  const files = labelsFor(changedFiles, { ...settings, choices }, readTitle(document), state.page.goal)
  setColors(settings.colors)
  const focus = state.page.focus ?? state.page.goal ?? defaultFocus(files)
  const sections = state.page.showAll ? [] : arrange(files, focus)
  const folds = new Set(sections.flatMap((section) => section.entries.flatMap(({ file, fold }) => (fold ? [file.block.id] : []))))
  const collapsed = reconcileFolds(files, (file) => folds.has(file.block.id))
  const firstOrder = -(files.length + sections.length + 1)
  const isFolded = (file: PageFile) => collapsed.has(file.block.id)
  if (range !== undefined && !state.page.showAll)
    requestChanges(pullRequest, range, [...files.filter((file) => !isFolded(file)), ...files.filter(isFolded)])
  requestSignedIn()
  if (range !== undefined && state.page.signedIn === true) requestGoal(pullRequest, files)
  if (state.page.showAll) removeLayout()
  else
    applyLayout(
      list,
      sections,
      firstOrder,
      isFolded,
      settings.catalogue,
      (file) => (file.priority === 'review' || !isFolded(file) ? (state.page.changes.get(file.path) ?? []) : []),
      (path, change) => {
        void saveChoice(pullRequest, path, change)
      },
    )
  if (state.page.showAll || hunkLabels === undefined || comparison === undefined) removeHunkFolds()
  else applyHunkFolds(files.filter((file) => !isFolded(file)), hunkLabels, comparison, state.page.expandedHunks, expandHunk)
  if (state.page.showAll) removeLineFolds()
  else
    applyLineFolds(
      files.filter((file) => !isFolded(file)),
      (file) => state.page.lineKinds.get(file.path),
      (file) => movedLines(state.page.moves, file.path),
      state.page.expandedHunks,
      expandHunk,
    )
  if (state.page.showAll) removeTreeView()
  else applyTreeView(files, treeByCategory, state.page.toggledCategories, treeViewHandlers)
  renderToolbar(
    list,
    {
      focus,
      note: state.page.goalNote,
      showAll: state.page.showAll,
      order: firstOrder - 1,
      counts: groups.map((group) => {
        const inGroup = files.filter((file) => file.group === group)
        return { group, files: inGroup.length, folded: inGroup.filter(isFolded).length }
      }),
    },
    handlers,
  )
  if (state.page.signedIn === false && !state.page.signInDismissed)
    showSignInPrompt(state.page.signInNote, signInHandlers.onSignIn, signInHandlers.onDismiss)
  else removeSignInPrompt()
}

const readCommits = (root: Document): Commits => ({ comparison: readComparison(root), range: readCommitRange(root) })

const requestCommits = (page: PageState) => {
  if (page.commitsRequested) return
  page.commitsRequested = true
  void readPageCopy(location.href).then((copy) => {
    page.commits = readCommits(copy)
    if (page === state.page) schedule()
  })
}

const noteNavigation = () => {
  if (location.pathname !== documentPathname) state.navigatedInPage = true
}

const update = async () => {
  noteNavigation()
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
  if (state.navigatedInPage) requestCommits(state.page)
  const readPathname = location.pathname
  const [page, choices, settings, hunkLabels, treeByCategory] = await Promise.all([
    readPage(document),
    loadChoices(pullRequest),
    loadSettings(),
    loadHunkLabels(),
    loadTreeByCategory(),
  ])
  if (location.pathname !== readPathname || (page.kind === 'ready' && !page.list.isConnected)) return
  if (page.kind === 'ready') {
    removeBanner()
    const { comparison, range } = state.navigatedInPage ? state.page.commits : readCommits(document)
    arrangePage(page.list, page.files, { pullRequest, choices, settings, hunkLabels, treeByCategory, comparison, range })
    return
  }
  clearEffects()
  if (page.kind === 'virtualized') showBanner(messages.virtualized)
  else if (Date.now() - state.page.enteredAt >= recognitionDeadlineMs) showBanner(messages.unrecognised)
}

window.addEventListener('popstate', noteNavigation)
new MutationObserver(() => {
  noteNavigation()
  schedule()
}).observe(document.body, {
  childList: true,
  subtree: true,
  attributeFilter: observedAttributes,
})
onStoredChange(schedule)
schedule()
