import type { FileChange } from '../../sem-diff/out/sem_diff.js'
import type { CommitRange } from '../github/input/pagedata.ts'
import {
  readCommitRange,
  readCommitRangeOf,
  readComparison,
  readPage,
  readPageCopy,
  readRows,
  readTitle,
  type ChangedFile,
} from '../github/input/reader.ts'
import {
  newRead,
  pullRequestRead,
  requestChanges,
  requestConversation,
  requestDiffs,
  requestTexts,
  requestList,
  type Read,
} from '../github/input/source.ts'
import { observedAttributes, pullRequestKey, pullRequestOf } from '../github/selectors.ts'
import { removeBanner, removeSignInPrompt, showBanner, showSignInPrompt } from '../github/view/banner.ts'
import { removeDiffstat, renderDiffstat } from '../github/view/diffstat.ts'
import { clearDrawing, drawPlan, pageFiles, type DrawHandlers } from '../github/view/draw.ts'
import { applyFolds, newFolds, observeFolds, restoreFolds, type Folds } from '../github/view/folds.ts'
import type { Settings } from '../logic/choices.ts'
import type { Focus } from '../logic/focus.ts'
import type { Comparison, HunkLabels } from '../logic/hunks.ts'
import type { Choice, Group } from '../logic/labels.ts'
import type { PullRequest } from '../logic/pullrequest.ts'
import { startReview, type Review } from '../logic/review.ts'
import { isParsed } from '../logic/semantic.ts'
import { gatewayModels } from '../llm/models.ts'
import { callGateway, isSignedIn, signInThroughWorker } from './signin.ts'
import {
  loadChoices,
  loadGatewayModel,
  loadHunkLabels,
  loadJevAnswer,
  loadRecentJevAnswer,
  loadSettings,
  loadTreeByCategory,
  onStoredChange,
  saveChoice,
  saveJevAnswer,
  saveTreeByCategory,
} from './storage.ts'

const recognitionDeadlineMs = 10_000
const revealDeadlineMs = 10_000
const settleDelayMs = 250

const signInPrompt = 'Sign in to the LLM provider for all features.'

const messages = {
  unrecognised: "Limelight: page layout not recognised. GitHub's default view is shown.",
  virtualized: "Limelight: this pull request is too large to group. GitHub's default view is shown.",
}

type Commits = { comparison: Comparison | undefined; range: CommitRange | undefined }

type View = {
  pathname: string
  enteredAt: number
  revealed: boolean
  focus: Focus | undefined
  showAll: boolean
  folds: Folds
  expandedHunks: Set<string>
  toggledCategories: Set<Group>
  signedInRequested: boolean
  signedIn: boolean | undefined
  signInNote: string
  signInDismissed: boolean
  commitsRequested: boolean
  commitsRead: boolean
  commits: Commits
}

type Reading = { drawn: boolean; read: Read; review: Review; changed: () => void }

type PageState = View & Reading

const newView = (pathname: string): View => ({
  pathname,
  enteredAt: Date.now(),
  revealed: false,
  focus: undefined,
  showAll: false,
  folds: newFolds(),
  expandedHunks: new Set(),
  toggledCategories: new Set(),
  signedInRequested: false,
  signedIn: undefined,
  signInNote: signInPrompt,
  signInDismissed: false,
  commitsRequested: false,
  commitsRead: false,
  commits: { comparison: undefined, range: undefined },
})

const models = gatewayModels(
  callGateway,
  { load: loadJevAnswer, loadRecent: loadRecentJevAnswer, save: saveJevAnswer },
  loadGatewayModel,
)

const diffInWorker = (files: FileChange[]) =>
  new Promise<string>((resolve) => {
    const port = chrome.runtime.connect()
    port.onMessage.addListener((result: string) => {
      port.disconnect()
      resolve(result)
    })
    port.postMessage(files)
  })

const newReading = (): Reading => {
  const read = newRead()
  // What is still being read or asked for other commits, or for another pull request, no longer changes the page.
  const changed = () => {
    if (state.page.read === read) schedule()
  }
  return { drawn: false, read, review: startReview(models, changed), changed }
}

const newPageState = (pathname: string): PageState => ({ ...newView(pathname), ...newReading() })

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

const drawHandlers = (pullRequest: string): DrawHandlers => ({
  onFocus: (focus) => {
    state.page.focus = focus
    schedule()
  },
  onShowAll: (showAll) => {
    state.page.showAll = showAll
    schedule()
  },
  onByCategory: (byCategory) => {
    void saveTreeByCategory(byCategory)
  },
  onToggle: (group) => {
    const toggled = state.page.toggledCategories
    if (!toggled.delete(group)) toggled.add(group)
    schedule()
  },
  onChoice: (path, change) => {
    void saveChoice(pullRequest, path, change)
  },
  onExpand: (key) => {
    state.page.expandedHunks.add(key)
    schedule()
  },
})

const clearEffects = () => {
  restoreFolds(state.page.folds)
  clearDrawing()
  removeSignInPrompt()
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

// Answers are for one pair of commits; a view of other commits starts again, apart from the requests still running.
const answersFor = (address: string, range: CommitRange) => {
  const known = state.page.read.range
  if (known !== undefined && (known.before !== range.before || known.after !== range.after))
    Object.assign(state.page, newReading())
  state.page.read.range = range
  state.page.read.shown.set(address, range)
}

type Stored = {
  pullRequest: string
  choices: Record<string, Choice>
  settings: Settings
  hunkLabels: HunkLabels | undefined
  treeByCategory: boolean
  comparison: Comparison | undefined
  range: CommitRange | undefined
  model: string
}

const commitsOf = (page: PageState, range: CommitRange | undefined): PullRequest['commits'] => {
  if (range !== undefined) return 'read'
  return page.commitsRequested && !page.commitsRead ? 'reading' : 'unread'
}

const arrangePage = (
  list: Element,
  changedFiles: ChangedFile[],
  { pullRequest, choices, settings, hunkLabels, treeByCategory, comparison, range, model }: Stored,
) => {
  if (range !== undefined) answersFor(location.pathname, range)
  const page = state.page
  const { read, review, changed, revealed } = page
  const reviewer = { focus: page.focus, showAll: page.showAll, ...observeFolds(page.folds, changedFiles) }
  const shown = changedFiles.map((file) => ({
    ...file,
    rows: !file.collapsed && file.loaded ? readRows(file.block) : undefined,
  }))
  const plan = review.plan(
    pullRequestRead(read, readTitle(document), commitsOf(page, range), shown),
    { settings, choices, hunkLabels, comparison, asking: page.signedIn, withIntent: model !== '' },
    reviewer,
  )
  if (range !== undefined && !page.showAll)
    requestChanges(
      read,
      pullRequest,
      range,
      [...plan.files.filter(({ folded }) => !folded), ...plan.files.filter(({ folded }) => folded)],
      diffInWorker,
      changed,
    )
  requestSignedIn()
  if (plan.wanted.conversation) requestConversation(read, pullRequest, changed)
  if (range !== undefined)
    requestTexts(
      read,
      pullRequest,
      range,
      plan.files.filter(({ path }) => plan.wanted.texts.includes(path)),
      changed,
    )
  const files = pageFiles(changedFiles, plan)
  // Nothing is folded before the page is revealed.
  if (revealed) applyFolds(page.folds, files)
  drawPlan(
    list,
    files,
    plan,
    {
      plain: page.showAll || !revealed,
      progress: revealed ? (plan.waiting ? 'updating' : 'done') : 'reading',
      showAll: page.showAll,
      colors: settings.colors,
      catalogue: settings.catalogue,
      treeByCategory,
      toggledCategories: page.toggledCategories,
      expandedHunks: page.expandedHunks,
    },
    drawHandlers(pullRequest),
  )
  if (page.signedIn === false && !page.signInDismissed)
    showSignInPrompt(page.signInNote, signInHandlers.onSignIn, signInHandlers.onDismiss)
  else removeSignInPrompt()
  // The page is drawn once, when every answer is in, and not kept waiting for one that is slow.
  if (!revealed && (!plan.waiting || Date.now() - page.enteredAt >= revealDeadlineMs)) {
    page.revealed = true
    page.drawn = true
    schedule()
  }
}

const readCommits = (root: Document): Commits => ({ comparison: readComparison(root), range: readCommitRange(root) })

const readShownCommits = async (pullRequest: string): Promise<Commits> => {
  try {
    const root = state.navigatedInPage ? await readPageCopy(location.href) : document
    return { comparison: readComparison(root), range: await readCommitRangeOf(root, pullRequest) }
  } catch {
    return { comparison: undefined, range: undefined }
  }
}

const requestCommits = (page: PageState, pullRequest: string) => {
  if (page.commitsRequested) return
  page.commitsRequested = true
  void readShownCommits(pullRequest).then((commits) => {
    page.commits = commits
    page.commitsRead = true
    if (page === state.page) schedule()
  })
}

// What needs no diff text is asked as soon as any page of the pull request opens, so that Files changed finds it answered.
const prepare = async (pullRequest: string) => {
  requestSignedIn()
  if (state.page.signedIn !== true) return
  requestList(state.page.read, pullRequest, state.page.changed)
  const readPathname = location.pathname
  const [choices, settings, model] = await Promise.all([loadChoices(pullRequest), loadSettings(), loadGatewayModel()])
  if (location.pathname !== readPathname) return
  // The intent needs nothing of the files or the commits, so what it is asked from is read before either.
  if (model !== '') requestConversation(state.page.read, pullRequest, state.page.changed)
  const { list } = state.page.read
  if (list === undefined) return
  answersFor(`${pullRequest}/changes`, list.range)
  const { read, review, changed } = state.page
  const known = pullRequestRead(
    read,
    readTitle(document),
    'read',
    list.files.map((file) => ({ ...file, rows: undefined })),
  )
  const plan = review.plan(
    known,
    { settings, choices, hunkLabels: undefined, comparison: undefined, asking: true, withIntent: model !== '' },
    { focus: undefined, showAll: false, opened: new Set(), closed: new Set() },
  )
  requestChanges(read, pullRequest, list.range, list.files, diffInWorker, changed)
  if (plan.wanted.conversation) requestConversation(read, pullRequest, changed)
  requestTexts(
    read,
    pullRequest,
    list.range,
    list.files.filter(({ path }) => plan.wanted.texts.includes(path)),
    changed,
  )
  // Lines are described once the moves between files are known, in the files Files changed will show open.
  if (!known.files.every((file) => !isParsed(file.path) || file.changes !== undefined)) return
  if (list.diffRange !== undefined)
    requestDiffs(
      read,
      pullRequest,
      list.diffRange,
      plan.files.flatMap(({ path, folded }) => (folded ? [] : [path])),
      changed,
    )
  // The count Files changed will show, once nothing that changes it is outstanding.
  if (plan.waiting || read.diffsAwaited > 0) removeDiffstat()
  else renderDiffstat(plan.linesLeft)
}

const noteNavigation = () => {
  if (location.pathname !== documentPathname) state.navigatedInPage = true
}

const update = async () => {
  noteNavigation()
  if (location.pathname !== state.page.pathname) {
    clearEffects()
    // Another page of the same pull request keeps its answers, and the requests still running keep reporting to them.
    const opened = pullRequestOf(location.pathname)
    if (opened === undefined || opened !== pullRequestOf(state.page.pathname)) state.page = newPageState(location.pathname)
    // A pull request drawn before is drawn at once: its answers are all there, and the sign-in is asked about again anyway.
    else
      Object.assign(state.page, newView(location.pathname), {
        revealed: state.page.drawn,
        signedIn: state.page.signedIn,
      })
    if (pullRequestKey(location.pathname) !== undefined) setTimeout(schedule, recognitionDeadlineMs)
    if (pullRequestKey(location.pathname) !== undefined) setTimeout(schedule, revealDeadlineMs)
  }
  const pullRequest = pullRequestKey(location.pathname)
  if (pullRequest === undefined) {
    removeBanner()
    const prepared = pullRequestOf(location.pathname)
    if (prepared !== undefined) await prepare(prepared)
    return
  }
  const inDocument = state.navigatedInPage ? undefined : readCommits(document)
  if (inDocument?.range === undefined) requestCommits(state.page, pullRequest)
  const readPathname = location.pathname
  const [page, choices, settings, hunkLabels, treeByCategory, model] = await Promise.all([
    readPage(document),
    loadChoices(pullRequest),
    loadSettings(),
    loadHunkLabels(),
    loadTreeByCategory(),
    loadGatewayModel(),
  ])
  if (location.pathname !== readPathname || (page.kind === 'ready' && !page.list.isConnected)) return
  if (page.kind === 'ready') {
    removeBanner()
    const { comparison, range } = inDocument?.range === undefined ? state.page.commits : inDocument
    // Until its own commits are read, an address is taken to show those it showed before: it does, unless something was pushed since.
    arrangePage(page.list, page.files, {
      pullRequest,
      choices,
      settings,
      hunkLabels,
      treeByCategory,
      comparison,
      range: range ?? state.page.read.shown.get(location.pathname),
      model,
    })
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
