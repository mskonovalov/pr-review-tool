import { removeBanner, removeSignInPrompt, showBanner, showSignInPrompt } from '../github/view/banner.ts'
import { movedBlocks, type TextRow } from '../logic/blocks.ts'
import { readChanges, readText, type ReadChanges } from '../github/input/changes.ts'
import { type Settings } from '../logic/choices.ts'
import { pullRequestKey, pullRequestOf, observedAttributes } from '../github/selectors.ts'
import { readJson } from '../logic/json.ts'
import { copiedDiff, copiedRows, hiddenInCopy, isCopiedMove, type DiffLine } from '../logic/copied.ts'
import { arrange, defaultFocus, intentDecision, openedByIntent, type Focus, type LabelledFile } from '../logic/focus.ts'
import { removeDiffstat, renderDiffstat } from '../github/view/diffstat.ts'
import { applyHunkFolds, removeHunkFolds } from '../github/view/hunkfold.ts'
import {
  formatHunkHeader,
  isMoveWithinHunk,
  movedHunkLabel,
  parseHunkHeader,
  skimLabelFor,
  type Comparison,
  type HunkLabel,
  type HunkLabels,
  type HunkRange,
} from '../logic/hunks.ts'
import {
  chatPath,
  chatText,
  intentRequest,
  keptIntentAgeMs,
  keptIntentRequest,
  parseIntent,
  parseKeptIntent,
  type KeptIntent,
} from '../llm/intent.ts'
import {
  coreRequest,
  generatedRequest,
  goalRequest,
  runRequest,
  jevAnswerKey,
  jevPath,
  parseCore,
  parseGenerated,
  parseGoal,
  parseRunAnswer,
} from '../llm/jev.ts'
import { goalNote, describedRun, trustedFocus } from '../logic/models.ts'
import {
  colorRules,
  groups,
  labelsFor,
  movedCodeLabel,
  type Choice,
  type ChosenColors,
  type Description,
  type FileLabels,
  type Group,
} from '../logic/labels.ts'
import { applyLayout, removeLayout, type PageFile } from '../github/view/layout.ts'
import { applyLineFolds, foldableRows, removeLineFolds } from '../github/view/linefold.ts'
import {
  changedRuns,
  foldSummary,
  hiddenLines,
  isRunFolded,
  lineFolds,
  sumLines,
  withContext,
  type DescribedRun,
  type LinePart,
  type MovedLines,
} from '../logic/linefolds.ts'
import { deletedBodies, movedLines, pairMoves, type Move } from '../logic/moves.ts'
import { problemNote } from '../logic/problems.ts'
import {
  collapseControl,
  readCommitRange,
  readCommitRangeOf,
  readDiffEntries,
  readDiffRange,
  readDiffs,
  readComparison,
  readDescription,
  readFileList,
  readHeadBranch,
  readPage,
  readHunkRows,
  readHunkRangeAt,
  readHunks,
  readPageCopy,
  readRowsAsDiff,
  readTitle,
  type ChangedFile,
} from '../github/input/reader.ts'
import { type ListedFile } from '../logic/pullrequest.ts'
import { describeChanges, isParsed, type ChangeItem, type SemanticChange } from '../logic/semantic.ts'
import { rawFilePath, type CommitRange } from '../github/input/pagedata.ts'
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
import { mcpServersPath, mcpToolPath, parseTicket, parseTicketServer, ticketIds, ticketRequest } from '../llm/ticket.ts'
import { removeToolbar, renderToolbar } from '../github/view/toolbar.ts'
import { applyTreeView, removeTreeView } from '../github/view/treeview.ts'

const recognitionDeadlineMs = 10_000
const revealDeadlineMs = 10_000
const settleDelayMs = 250
const filesReadTogether = 8
const jevAskedTogether = 16

const signInPrompt = 'Sign in to the LLM provider for all features.'

const messages = {
  unrecognised: "Limelight: page layout not recognised. GitHub's default view is shown.",
  virtualized: "Limelight: this pull request is too large to group. GitHub's default view is shown.",
}

type Commits = { comparison: Comparison | undefined; range: CommitRange | undefined }

type JevTask = () => Promise<void>

type View = {
  pathname: string
  enteredAt: number
  revealed: boolean
  focus: Focus | undefined
  showAll: boolean
  collapsedByExtension: Set<string>
  collapsedByOthers: Set<string>
  expandedByUser: Set<string>
  awaitedCollapsed: Map<string, boolean>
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

type Answers = {
  drawn: boolean
  range: CommitRange | undefined
  shown: Map<string, CommitRange>
  listRequested: boolean
  list: { files: ListedFile[]; range: CommitRange; diffRange: string | undefined } | undefined
  diffs: Map<string, DiffLine[]>
  diffsRequested: Set<string>
  diffsAwaited: number
  changesRequested: Set<string>
  unreadFiles: Set<string>
  unanswered: number
  semanticChanges: Map<string, SemanticChange[]>
  moves: Move[]
  changes: Map<string, ChangeItem[]>
  conversation: Promise<{ description: string; branch: string }> | undefined
  intent: Promise<string | undefined> | undefined
  coreRequested: boolean
  coreSettled: boolean
  coreScores: Map<string, number>
  intentNote: string
  goalRequested: boolean
  goalSettled: boolean
  goal: Focus | undefined
  goalNote: string
  hunksChecked: Set<string>
  runsRequested: Set<string>
  describedRuns: Map<string, DescribedRun[]>
  jevTasks: JevTask[]
  jevRunning: number
  generatedRequested: Set<string>
  generatedFiles: Set<string>
  skimmedFiles: Map<string, string>
  foundHunkLabels: Map<string, HunkLabel>
}

type PageState = View & Answers

const newView = (pathname: string): View => ({
  pathname,
  enteredAt: Date.now(),
  revealed: false,
  focus: undefined,
  showAll: false,
  collapsedByExtension: new Set(),
  collapsedByOthers: new Set(),
  expandedByUser: new Set(),
  awaitedCollapsed: new Map(),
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

const newAnswers = (): Answers => ({
  drawn: false,
  range: undefined,
  shown: new Map(),
  listRequested: false,
  list: undefined,
  diffs: new Map(),
  diffsRequested: new Set(),
  diffsAwaited: 0,
  changesRequested: new Set(),
  unreadFiles: new Set(),
  unanswered: 0,
  semanticChanges: new Map(),
  moves: [],
  changes: new Map(),
  conversation: undefined,
  intent: undefined,
  coreRequested: false,
  coreSettled: false,
  coreScores: new Map(),
  intentNote: '',
  goalRequested: false,
  goalSettled: false,
  goal: undefined,
  goalNote: '',
  hunksChecked: new Set(),
  runsRequested: new Set(),
  describedRuns: new Map(),
  jevTasks: [],
  jevRunning: 0,
  generatedRequested: new Set(),
  generatedFiles: new Set(),
  skimmedFiles: new Map(),
  foundHunkLabels: new Map(),
})

const newPageState = (pathname: string): PageState => ({ ...newView(pathname), ...newAnswers() })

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
  removeDiffstat()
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
  model: string
}

const expandHunk = (key: string) => {
  state.page.expandedHunks.add(key)
  schedule()
}

const storeChanges = (page: PageState, { changes, unread }: ReadChanges) => {
  changes.forEach((list, path) => {
    page.semanticChanges.set(path, list)
  })
  unread.forEach((path) => {
    page.unreadFiles.add(path)
  })
  page.moves = pairMoves([...page.semanticChanges.values()].flat())
  page.changes = new Map([...page.semanticChanges].map(([path, list]) => [path, describeChanges(list, page.moves)]))
  if (page === state.page) schedule()
}

const readInTurn = async (page: PageState, pullRequest: string, range: CommitRange, files: ListedFile[]) => {
  const starts = Array.from({ length: Math.ceil(files.length / filesReadTogether) }, (_, index) => index * filesReadTogether)
  for (const start of starts)
    storeChanges(page, await readChanges(pullRequest, range, files.slice(start, start + filesReadTogether)))
}

const requestChanges = (pullRequest: string, range: CommitRange, files: ListedFile[]) => {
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

const askStored = async (path: string, body: string, read: (answer: string) => string) => {
  const key = await jevAnswerKey(body)
  const stored = await loadJevAnswer(key)
  if (stored !== undefined) return { status: 200, body: stored }
  const answer = await callGateway({ path, method: 'POST', body })
  const text = read(answer.body)
  // Storage can be full; the answer is then used on this page only.
  if (answer.status === 200 && text !== '') await saveJevAnswer(key, text).catch(() => undefined)
  return { status: answer.status, body: text }
}

const askJev = (body: string) => askStored(jevPath, body, (answer) => answer)

// A question of the queue that gets no answer fails, so that it is counted and the toolbar can say so.
const askJevInTurn = async (body: string) => {
  const answer = await askJev(body)
  if (answer.status !== 200) throw new Error(`HTTP ${String(answer.status)}`)
  return answer
}

const conversationOf = (page: PageState, pullRequest: string) => {
  page.conversation ??= readPageCopy(pullRequest).then((copy) => ({
    description: readDescription(copy),
    branch: readHeadBranch(copy),
  }))
  return page.conversation
}

const gateway: { ticketServer: Promise<string | undefined> | undefined } = { ticketServer: undefined }

// The gateway's servers are the same for every pull request, so they are listed once for the tab.
const ticketServerOf = () => {
  gateway.ticketServer ??= callGateway({ path: mcpServersPath, method: 'GET' })
    .then((answer) => parseTicketServer(readJson(answer.body)))
    .catch(() => undefined)
  return gateway.ticketServer
}

const askForTicket = async (server: string | undefined, ids: string[]) => {
  if (server === undefined) return undefined
  const tickets = await Promise.all(
    ids.map(async (id) => {
      const body = JSON.stringify(ticketRequest(server, id))
      return parseTicket(id, readJson((await callGateway({ path: mcpToolPath, method: 'POST', body })).body))
    }),
  )
  return tickets.find((ticket) => ticket !== undefined)
}

const askJevWhetherCore = async (page: PageState, intent: string, file: LabelledFile) => {
  const answer = await askJevInTurn(JSON.stringify(coreRequest(intent, file, page.changes.get(file.path) ?? [])))
  const score = parseCore(readJson(answer.body))
  if (score !== undefined) page.coreScores.set(file.path, score)
}

const intentWithTicket = ({ intent, ticket }: KeptIntent) => `${intent} (with ticket ${ticket})`

const askForIntent = async (page: PageState, pullRequest: string, model: string) => {
  try {
    const title = readTitle(document)
    const server = ticketServerOf()
    const { description, branch } = await conversationOf(page, pullRequest)
    const ids = ticketIds(title, branch, description)
    const key = await jevAnswerKey(keptIntentRequest(model, title, description, ids))
    const kept = ids.length === 0 ? undefined : parseKeptIntent(await loadRecentJevAnswer(key, keptIntentAgeMs))
    if (kept !== undefined) {
      page.intentNote = intentWithTicket(kept)
      return kept.intent
    }
    // Without the ticket the intent comes from the title and the description alone.
    const ticket = await askForTicket(await server, ids).catch(() => undefined)
    const request = intentRequest(model, title, description, ticket)
    const answer = await askStored(chatPath, JSON.stringify(request), chatText)
    const intent = parseIntent(answer.body)
    if (intent === undefined) throw new Error(`HTTP ${String(answer.status)}`)
    if (ticket === undefined) {
      page.intentNote = intent
      return intent
    }
    // A ticket that could not be read may be readable on the next visit, so only an intent made with it is kept under its id.
    const made = { intent, ticket: ticket.id }
    await saveJevAnswer(key, JSON.stringify(made)).catch(() => undefined)
    page.intentNote = intentWithTicket(made)
    return intent
  } catch (error) {
    page.intentNote = `Intent not found: ${error instanceof Error ? error.message : String(error)}`
    return undefined
  }
}

const askForCore = async (page: PageState, asked: Promise<string | undefined>, files: LabelledFile[]) => {
  const intent = await asked
  if (intent !== undefined) {
    const answered = files.map(
      (file) =>
        new Promise<void>((settle) => {
          page.jevTasks.push(() =>
            askJevWhetherCore(page, intent, file).finally(() => {
              settle()
            }),
          )
        }),
    )
    runJevTasks(page)
    await Promise.all(answered)
  }
  page.coreSettled = true
  if (page === state.page) schedule()
}

const changesRead = (page: PageState, files: { path: string }[]) =>
  files.every((file) => !isParsed(file.path) || page.semanticChanges.has(file.path))

// The intent needs nothing of the files or the commits, so it is asked for before either is read.
const requestIntent = (pullRequest: string, model: string) => {
  const page = state.page
  page.intent ??= askForIntent(page, pullRequest, model)
  return page.intent
}

const requestCore = (pullRequest: string, model: string, files: LabelledFile[]) => {
  const page = state.page
  const intent = requestIntent(pullRequest, model)
  if (page.coreRequested || !changesRead(page, files)) return
  page.coreRequested = true
  void askForCore(page, intent, files)
}

const askJevForGoal = async (page: PageState, pullRequest: string, files: LabelledFile[]) => {
  try {
    const { description } = await conversationOf(page, pullRequest)
    const request = goalRequest(readTitle(document), description, files, page.changes)
    const answer = await askJev(JSON.stringify(request))
    const goal = parseGoal(readJson(answer.body))
    if (goal === undefined) throw new Error(`HTTP ${String(answer.status)}`)
    page.goal = trustedFocus(goal)
    page.goalNote = goalNote(goal)
  } catch (error) {
    page.goalNote = `Jev: ${error instanceof Error ? error.message : String(error)}`
  }
  page.goalSettled = true
  if (page === state.page) schedule()
}

const requestGoal = (pullRequest: string, files: LabelledFile[]) => {
  const page = state.page
  if (page.goalRequested || !changesRead(page, files)) return
  page.goalRequested = true
  void askJevForGoal(page, pullRequest, files)
}

const hunkKey = (path: string, range: HunkRange) => `${path} ${formatHunkHeader(range)}`

const askJevForRun = async (
  page: PageState,
  path: string,
  range: HunkRange,
  body: string,
  catalogue: Description[],
) => {
  const answer = await askJevInTurn(body)
  const described = parseRunAnswer(readJson(answer.body), catalogue)
  const run = described === undefined ? undefined : describedRun(range, described)
  if (run !== undefined) page.describedRuns.set(path, [...(page.describedRuns.get(path) ?? []), run])
}

const runJevTasks = (page: PageState) => {
  while (page.jevRunning < jevAskedTogether) {
    const task = page.jevTasks.shift()
    if (task === undefined) return
    page.jevRunning += 1
    void task()
      // Without an answer the page stays as it is without Jev.
      .catch(() => {
        page.unanswered += 1
      })
      .then(() => {
        page.jevRunning -= 1
        runJevTasks(page)
        if (page === state.page) schedule()
      })
  }
}

const askJevWhetherGenerated = async (page: PageState, pullRequest: string, range: CommitRange, file: ListedFile) => {
  const commit = file.status === 'removed' ? range.before : range.after
  const content = await readText(rawFilePath(pullRequest, commit, file.path))
  if (content === undefined) return
  const body = JSON.stringify(generatedRequest(file.path, content))
  const answer = await askJevInTurn(body)
  if (parseGenerated(readJson(answer.body))) page.generatedFiles.add(file.path)
}

const requestGenerated = (
  pullRequest: string,
  range: CommitRange,
  files: (ListedFile & FileLabels)[],
  choices: Record<string, Choice>,
) => {
  const page = state.page
  files
    .filter((file) => file.status !== 'renamed' && file.group !== 'generated' && choices[file.path]?.group === undefined)
    .filter((file) => !page.generatedRequested.has(file.path))
    .forEach((file) => {
      page.generatedRequested.add(file.path)
      page.jevTasks.push(() => askJevWhetherGenerated(page, pullRequest, range, file))
    })
  runJevTasks(page)
}

const foundChoice = (page: PageState, opened: string[], path: string, choice: Choice | undefined): Choice => {
  const group: Choice = page.generatedFiles.has(path) ? { group: 'generated' } : {}
  const skim: Choice = page.skimmedFiles.has(path) ? { priority: 'skim' } : {}
  const intent: Choice = opened.includes(path) ? { priority: 'review' } : {}
  return { ...group, ...skim, ...intent, ...choice }
}

const findSkimmedFiles = (
  files: PageFile[],
  partsOf: (file: PageFile) => LinePart[],
  skimLabel: (path: string, range: HunkRange) => HunkLabel | undefined,
) => {
  const page = state.page
  files
    .filter((file) => file.loaded && !page.skimmedFiles.has(file.path))
    .forEach((file) => {
      const rows = foldableRows(file.block)
      const folds = lineFolds(rows, partsOf(file))
      const summary = foldSummary(rows, folds, (run) => {
        const hunk = readHunkRangeAt(rows, run.first)
        return hunk === undefined ? undefined : skimLabel(file.path, hunk)?.description
      })
      if (summary === undefined) return
      page.skimmedFiles.set(file.path, summary)
      schedule()
    })
}

const blockMoves = (rows: TextRow[], catalogue: Description[]) =>
  (catalogue.find(({ label }) => label === movedCodeLabel)?.priority ?? 'skim') === 'skim' ? movedBlocks(rows) : []

const findMovedHunks = (files: PageFile[], catalogue: Description[]) => {
  const page = state.page
  const movedPriority = catalogue.find(({ label }) => label === movedCodeLabel)?.priority ?? 'skim'
  files
    .filter((file) => !isParsed(file.path) || page.semanticChanges.has(file.path))
    .forEach((file) => {
      readHunks(file.block).forEach((hunk) => {
        const key = hunkKey(file.path, hunk.range)
        if (page.hunksChecked.has(key)) return
        page.hunksChecked.add(key)
        if (isMoveWithinHunk(readHunkRows(hunk.lineRows)))
          page.foundHunkLabels.set(key, movedHunkLabel(file.path, hunk.range, movedPriority))
      })
    })
}

const askAboutRun = (
  page: PageState,
  title: string,
  file: LabelledFile,
  range: HunkRange,
  header: string,
  diff: string,
  catalogue: Description[],
) => {
  const body = JSON.stringify(runRequest(title, file, page.changes.get(file.path) ?? [], header, diff, catalogue))
  page.jevTasks.push(() =>
    page.generatedFiles.has(file.path) ? Promise.resolve() : askJevForRun(page, file.path, range, body, catalogue),
  )
}

const describeRuns = (files: PageFile[], catalogue: Description[], partsOf: (file: PageFile) => LinePart[]) => {
  const page = state.page
  const title = readTitle(document)
  files
    .filter((file) => !isParsed(file.path) || page.semanticChanges.has(file.path))
    .forEach((file) => {
      const rows = foldableRows(file.block)
      const folds = lineFolds(rows, partsOf(file))
      changedRuns(rows).forEach((run) => {
        const key = hunkKey(file.path, run.range)
        if (page.runsRequested.has(key) || isRunFolded(run, folds)) return
        page.runsRequested.add(key)
        const context = withContext(rows, run)
        const { header, diff } = readRowsAsDiff(rows, context.first, context.last)
        const hunk = parseHunkHeader(header)
        if (hunk !== undefined && page.foundHunkLabels.has(hunkKey(file.path, hunk))) return
        askAboutRun(page, title, file, run.range, header, diff, catalogue)
      })
    })
  runJevTasks(page)
}

// The same runs, found in the diff GitHub sent and not on the page, so that they can be asked about before the page shows them.
const describeCopiedRuns = (files: LabelledFile[], catalogue: Description[]) => {
  const page = state.page
  const title = readTitle(document)
  files.forEach((file) => {
    const rows = copiedRows(page.diffs.get(file.path) ?? [])
    const bodies = deletedBodies(page.semanticChanges.get(file.path) ?? [], page.moves)
    const folds = lineFolds(rows, [...movedLines(page.moves, file.path), ...bodies, ...blockMoves(rows, catalogue)])
    changedRuns(rows).forEach((run) => {
      const key = hunkKey(file.path, run.range)
      // A hunk that only moves lines is left to the page, which hides it whole.
      if (page.runsRequested.has(key) || isRunFolded(run, folds) || isCopiedMove(rows, run.first)) return
      page.runsRequested.add(key)
      const context = withContext(rows, run)
      const { header, diff } = copiedDiff(rows, context.first, context.last)
      askAboutRun(page, title, file, run.range, header, diff, catalogue)
    })
  })
  runJevTasks(page)
}

const labelled = <F extends ListedFile>(
  files: F[],
  opened: string[],
  choices: Record<string, Choice>,
  settings: Settings,
) => {
  const found = Object.fromEntries(
    [...state.page.generatedFiles, ...state.page.skimmedFiles.keys(), ...opened].map((path) => [
      path,
      foundChoice(state.page, opened, path, choices[path]),
    ]),
  )
  return labelsFor(files, { ...settings, choices: { ...choices, ...found } }, readTitle(document), state.page.goal)
}

// Answers are for one pair of commits; a view of other commits starts again, apart from the requests still running.
const answersFor = (address: string, range: CommitRange) => {
  const known = state.page.range
  if (known !== undefined && (known.before !== range.before || known.after !== range.after))
    state.page = { ...state.page, ...newAnswers() }
  state.page.range = range
  state.page.shown.set(address, range)
}

const arrangePage = (
  list: Element,
  changedFiles: ChangedFile[],
  { pullRequest, choices, settings, hunkLabels, treeByCategory, comparison, range, model }: Stored,
) => {
  if (range !== undefined) answersFor(location.pathname, range)
  const { revealed } = state.page
  const skimmedBefore = state.page.skimmedFiles.size
  const intentAsked = state.page.signedIn === true && model !== ''
  // Until the scores are in, nothing is opened for the intent, so that no file is opened and then folded again.
  const intentKnown = state.page.signedIn !== undefined && (!intentAsked || state.page.coreSettled)
  const judged = labelled(changedFiles, [], choices, settings)
  const opened = intentKnown ? openedByIntent(judged, state.page.coreScores) : []
  const files = labelled(changedFiles, opened, choices, settings)
  setColors(settings.colors)
  const focus = state.page.focus ?? state.page.goal ?? defaultFocus(files)
  const sections = state.page.showAll ? [] : arrange(files, focus)
  const folds = new Set(sections.flatMap((section) => section.entries.flatMap(({ file, fold }) => (fold ? [file.block.id] : []))))
  // Nothing is folded before the page is revealed, so a file that will be is taken as folded already.
  const collapsed = revealed
    ? reconcileFolds(files, (file) => folds.has(file.block.id))
    : new Set(files.flatMap((file) => (file.collapsed || folds.has(file.block.id) ? [file.block.id] : [])))
  const plain = state.page.showAll || !revealed
  const firstOrder = -(files.length + sections.length + 1)
  const isFolded = (file: PageFile) => collapsed.has(file.block.id)
  if (range !== undefined && !state.page.showAll)
    requestChanges(pullRequest, range, [...files.filter((file) => !isFolded(file)), ...files.filter(isFolded)])
  requestSignedIn()
  if (intentAsked) requestCore(pullRequest, model, files)
  if (range !== undefined && state.page.signedIn === true) requestGoal(pullRequest, files)
  if (range !== undefined && state.page.signedIn === true) requestGenerated(pullRequest, range, files, choices)
  if (plain) removeLayout()
  else
    applyLayout(
      list,
      sections,
      firstOrder,
      isFolded,
      settings.catalogue,
      (file) => (file.priority === 'review' || !isFolded(file) ? (state.page.changes.get(file.path) ?? []) : []),
      (file) => {
        const score = state.page.coreScores.get(file.path)
        const summary = state.page.skimmedFiles.get(file.path)
        return [
          ...(score === undefined ? [] : [`intent ${score.toFixed(2)}`]),
          ...(summary === undefined ? [] : [`all changes skimmed: ${summary}`]),
        ].join(' · ')
      },
      (path, change) => {
        void saveChoice(pullRequest, path, change)
      },
    )
  const unfolded = files.filter((file) => !isFolded(file))
  if (!state.page.showAll) findMovedHunks(unfolded, settings.catalogue)
  const bodiesOf = (path: string) => deletedBodies(state.page.semanticChanges.get(path) ?? [], state.page.moves)
  const blocks = new Map<string, MovedLines[]>()
  const blocksOf = (file: PageFile) => {
    const known = blocks.get(file.path)
    if (known !== undefined) return known
    const shown = !file.collapsed && file.loaded
    const rows = shown ? foldableRows(file.block) : copiedRows(state.page.diffs.get(file.path) ?? [])
    const found = blockMoves(rows, settings.catalogue)
    blocks.set(file.path, found)
    return found
  }
  const partsOf = (file: PageFile): LinePart[] => [
    ...movedLines(state.page.moves, file.path),
    ...bodiesOf(file.path),
    ...blocksOf(file),
    ...(state.page.describedRuns.get(file.path) ?? []),
  ]
  if (!state.page.showAll && state.page.signedIn === true) describeRuns(unfolded, settings.catalogue, partsOf)
  const skimLabel = (path: string, range: HunkRange) => {
    // Such a hunk already shows only the signature and the closing line of what was deleted.
    const holdsBody = bodiesOf(path).some(
      ({ start, end }) => start >= range.oldStart && end < range.oldStart + range.oldLength,
    )
    if (holdsBody) return undefined
    const loaded =
      hunkLabels === undefined || comparison === undefined
        ? undefined
        : skimLabelFor(hunkLabels, comparison, path, range)
    const described = state.page.foundHunkLabels.get(hunkKey(path, range))
    return loaded ?? (described?.priority === 'skim' ? described : undefined)
  }
  if (!state.page.showAll) findSkimmedFiles(unfolded, partsOf, skimLabel)
  // A file opened by hand or for the intent is there to be read, so it is never left with everything behind bars.
  const shownWhole = (file: PageFile) =>
    state.page.skimmedFiles.has(file.path) &&
    (state.page.expandedByUser.has(file.block.id) || opened.includes(file.path))
  const barred = unfolded.filter((file) => !shownWhole(file))
  if (plain) removeHunkFolds()
  else applyHunkFolds(barred, skimLabel, state.page.expandedHunks, expandHunk)
  if (plain) removeLineFolds()
  else applyLineFolds(barred, partsOf, state.page.expandedHunks, expandHunk)
  if (plain) removeTreeView()
  else applyTreeView(files, treeByCategory, state.page.toggledCategories, treeViewHandlers)
  const movesSkimmed = (settings.catalogue.find(({ label }) => label === movedCodeLabel)?.priority ?? 'skim') === 'skim'
  const hiddenIn = (file: PageFile) => {
    // A file the page shows no rows of, such as one marked as viewed, is counted from its copied diff if there is one.
    if (file.collapsed || !file.loaded)
      return hiddenInCopy(copiedRows(state.page.diffs.get(file.path) ?? []), partsOf(file), movesSkimmed).lines
    const rows = foldableRows(file.block)
    const skimmed = new Set(
      readHunks(file.block).flatMap((hunk) => (skimLabel(file.path, hunk.range) === undefined ? [] : hunk.lineRows)),
    )
    return hiddenLines(rows, lineFolds(rows, partsOf(file)), ({ row }) => skimmed.has(row))
  }
  if (plain) removeDiffstat()
  else {
    const kept = files.filter((file) => !folds.has(file.block.id))
    const shown = sumLines(kept)
    const hidden = sumLines(kept.filter((file) => !shownWhole(file)).map(hiddenIn))
    renderDiffstat({ additions: shown.additions - hidden.additions, deletions: shown.deletions - hidden.deletions })
  }
  const commitsAwaited = state.page.commitsRequested && !state.page.commitsRead
  const filesAwaited = range === undefined ? commitsAwaited : !changesRead(state.page, files)
  const answersAwaited =
    state.page.signedIn === true &&
    range !== undefined &&
    (!state.page.goalSettled ||
      (intentAsked && !state.page.coreSettled) ||
      state.page.jevTasks.length > 0 ||
      state.page.jevRunning > 0)
  // A file found all skimmed in this pass changes its label, and with it what is asked, only in the next one.
  const waiting =
    !state.page.showAll &&
    (state.page.signedIn === undefined ||
      filesAwaited ||
      answersAwaited ||
      state.page.skimmedFiles.size > skimmedBefore)
  renderToolbar(
    list,
    {
      focus,
      progress: revealed ? (waiting ? 'updating' : 'done') : 'reading',
      note: state.page.goalNote,
      summary: state.page.intentNote,
      decision: intentKnown ? intentDecision(judged, state.page.coreScores, opened) : '',
      problem: problemNote({
        commitsUnread: range === undefined && !commitsAwaited,
        unreadFiles: state.page.unreadFiles.size,
        unanswered: state.page.unanswered,
      }),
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
  // The page is drawn once, when every answer is in, and not kept waiting for one that is slow.
  if (!revealed && (!waiting || Date.now() - state.page.enteredAt >= revealDeadlineMs)) {
    state.page.revealed = true
    state.page.drawn = true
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

const requestList = (page: PageState, pullRequest: string) => {
  if (page.listRequested) return
  page.listRequested = true
  void readPageCopy(`${pullRequest}/changes`).then(async (copy) => {
    const files = readFileList(copy)
    const range = await readCommitRangeOf(copy, pullRequest)
    page.list = files === undefined || range === undefined ? undefined : { files, range, diffRange: readDiffRange(copy) }
    readDiffs(copy).forEach((lines, path) => page.diffs.set(path, lines))
    if (page === state.page) schedule()
  })
}

// What needs no diff text is asked as soon as any page of the pull request opens, so that Files changed finds it answered.
// The count Files changed will show, once nothing that changes it is outstanding. Files that hide every change are noted too.
const showLinesLeft = (open: LabelledFile[], opened: string[], catalogue: Description[], model: string) => {
  const page = state.page
  const movesSkimmed = (catalogue.find(({ label }) => label === movedCodeLabel)?.priority ?? 'skim') === 'skim'
  const skimmedBefore = page.skimmedFiles.size
  const hidden = open.map((file) => {
    const rows = copiedRows(page.diffs.get(file.path) ?? [])
    const parts = [
      ...movedLines(page.moves, file.path),
      ...deletedBodies(page.semanticChanges.get(file.path) ?? [], page.moves),
      ...blockMoves(rows, catalogue),
      ...(page.describedRuns.get(file.path) ?? []),
    ]
    const { lines, summary } = hiddenInCopy(rows, parts, movesSkimmed)
    if (summary !== undefined && !page.skimmedFiles.has(file.path)) page.skimmedFiles.set(file.path, summary)
    // A file opened for the intent is shown whole when every change in it would be hidden.
    return summary !== undefined && opened.includes(file.path) ? { additions: 0, deletions: 0 } : lines
  })
  const relabelled = page.skimmedFiles.size > skimmedBefore
  if (relabelled) schedule()
  const awaited =
    relabelled ||
    !page.goalSettled ||
    (model !== '' && !page.coreSettled) ||
    page.jevTasks.length > 0 ||
    page.jevRunning > 0 ||
    page.diffsAwaited > 0
  if (awaited) {
    removeDiffstat()
    return
  }
  const all = sumLines(open)
  const out = sumLines(hidden)
  renderDiffstat({ additions: all.additions - out.additions, deletions: all.deletions - out.deletions })
}

const diffsReadTogether = 10

// GitHub leaves some diffs, at times all of them, out of the page; its own request for them brings the rest.
const requestDiffs = (page: PageState, pullRequest: string, range: string, paths: string[]) => {
  const wanted = paths.filter((path) => !page.diffs.has(path) && !page.diffsRequested.has(path))
  wanted.forEach((path) => page.diffsRequested.add(path))
  const starts = Array.from({ length: Math.ceil(wanted.length / diffsReadTogether) }, (_, index) => index * diffsReadTogether)
  starts.forEach((start) => {
    page.diffsAwaited += 1
    void readDiffEntries(pullRequest, wanted.slice(start, start + diffsReadTogether), range)
      .then((diffs) => {
        diffs.forEach((lines, path) => page.diffs.set(path, lines))
      })
      .finally(() => {
        page.diffsAwaited -= 1
        if (page === state.page) schedule()
      })
  })
}

const prepare = async (pullRequest: string) => {
  requestSignedIn()
  if (state.page.signedIn !== true) return
  requestList(state.page, pullRequest)
  const readPathname = location.pathname
  const [choices, settings, model] = await Promise.all([loadChoices(pullRequest), loadSettings(), loadGatewayModel()])
  if (location.pathname !== readPathname) return
  if (model !== '') void requestIntent(pullRequest, model)
  const { list } = state.page
  if (list === undefined) return
  answersFor(`${pullRequest}/changes`, list.range)
  const files = labelled(list.files, [], choices, settings)
  requestChanges(pullRequest, list.range, files)
  if (model !== '') requestCore(pullRequest, model, files)
  requestGoal(pullRequest, files)
  requestGenerated(pullRequest, list.range, files, choices)
  // Lines are described once the moves between files are known, in the files Files changed will show open.
  if (!changesRead(state.page, files)) return
  const opened = model === '' || state.page.coreSettled ? openedByIntent(files, state.page.coreScores) : []
  const shown = labelled(list.files, opened, choices, settings)
  const open = arrange(shown, state.page.goal ?? defaultFocus(shown)).flatMap(({ entries }) =>
    entries.flatMap(({ file, fold }) => (fold ? [] : [file])),
  )
  if (list.diffRange !== undefined)
    requestDiffs(
      state.page,
      pullRequest,
      list.diffRange,
      open.map(({ path }) => path),
    )
  describeCopiedRuns(open, settings.catalogue)
  showLinesLeft(open, opened, settings.catalogue, model)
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
      range: range ?? state.page.shown.get(location.pathname),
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
