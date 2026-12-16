import { formatHunkHeader, parseHunkHeader, type HunkRange } from '../contract/hunk.ts'
import type { ChangeItem, FileLabels, FilePlan, Plan } from '../contract/plan.ts'
import type { Conversation, PullRequest, ReviewFile } from '../contract/pullrequest.ts'
import { groups, type Choice, type Description, type Focus } from '../contract/vocabulary.ts'
import { hunkBars, lineBars } from './bars.ts'
import { movedBlocks } from './blocks.ts'
import type { Settings } from './choices.ts'
import { arrange, defaultFocus, intentDecision, openedByIntent } from './focus.ts'
import { isMoveWithinHunk, movedHunkLabel, skimLabelFor, type HunkLabel, type HunkLabels } from './hunks.ts'
import type { Comparison } from '../contract/pullrequest.ts'
import { labelsFor, movedCodeLabel } from './labels.ts'
import {
  changedRuns,
  isRunFolded,
  lineFolds,
  sumLines,
  withContext,
  type DeletedBody,
  type DescribedRun,
  type LinePart,
  type MovedLines,
} from './linefolds.ts'
import { describedRun, goalNote, trustedFocus, type Models } from './models/models.ts'
import { deletedBodies, movedLines, pairMoves, type Move } from './moves.ts'
import { problemNote } from './problems.ts'
import { hiddenInRows, hunksOf, rowsDiff, rowsOf, type Row } from './rows.ts'
import { describeChanges, isParsed } from './semantic.ts'

const askedTogether = 16

// `opened` are the files the reviewer opened by hand, `closed` those the reviewer or GitHub collapsed.
export type Reviewer = { focus: Focus | undefined; showAll: boolean; opened: Set<string>; closed: Set<string> }

export type Context = {
  settings: Settings
  choices: Record<string, Choice>
  hunkLabels: HunkLabels | undefined
  comparison: Comparison | undefined
  // Whether the models can be asked; undefined until that is known.
  asking: boolean | undefined
  withIntent: boolean
}

type Task = () => Promise<void>

type ReadFile = Omit<ReviewFile, 'rows'> & { rows: Row[] | undefined }

type Labelled = ReadFile & FileLabels

type Answers = {
  read: number
  moves: Move[]
  changes: Map<string, ChangeItem[]>
  intent: Promise<string | undefined> | undefined
  intentNote: string
  coreRequested: boolean
  coreSettled: boolean
  coreScores: Map<string, number>
  goalRequested: boolean
  goalSettled: boolean
  goal: Focus | undefined
  goalNote: string
  hunksChecked: Set<string>
  foundHunkLabels: Map<string, HunkLabel>
  runsRequested: Set<string>
  describedRuns: Map<string, DescribedRun[]>
  tasks: Task[]
  running: number
  unanswered: number
  generatedRequested: Set<string>
  generatedSettled: Set<string>
  generatedFiles: Set<string>
  skimmedFiles: Map<string, string>
}

const newAnswers = (): Answers => ({
  read: 0,
  moves: [],
  changes: new Map(),
  intent: undefined,
  intentNote: '',
  coreRequested: false,
  coreSettled: false,
  coreScores: new Map(),
  goalRequested: false,
  goalSettled: false,
  goal: undefined,
  goalNote: '',
  hunksChecked: new Set(),
  foundHunkLabels: new Map(),
  runsRequested: new Set(),
  describedRuns: new Map(),
  tasks: [],
  running: 0,
  unanswered: 0,
  generatedRequested: new Set(),
  generatedSettled: new Set(),
  generatedFiles: new Set(),
  skimmedFiles: new Map(),
})

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

const hunkKey = (path: string, range: HunkRange) => `${path} ${formatHunkHeader(range)}`

const changesRead = (files: ReadFile[]) => files.every((file) => !isParsed(file.path) || file.changes !== undefined)

// Answers are for one pair of commits: a view of other commits needs a review of its own.
export const startReview = (models: Models, onChange: () => void) => {
  const answers = newAnswers()

  const runTasks = () => {
    while (answers.running < askedTogether) {
      const task = answers.tasks.shift()
      if (task === undefined) return
      answers.running += 1
      void task()
        // Without an answer the page stays as it is without Jev.
        .catch(() => {
          answers.unanswered += 1
        })
        .then(() => {
          answers.running -= 1
          runTasks()
          onChange()
        })
    }
  }

  const askForIntent = async (title: string, { description, branch }: Conversation) => {
    try {
      const { intent, ticket } = await models.intent(title, description, branch)
      answers.intentNote = ticket === undefined ? intent : `${intent} (with ticket ${ticket})`
      return intent
    } catch (error) {
      answers.intentNote = `Intent not found: ${reasonOf(error)}`
      return undefined
    } finally {
      onChange()
    }
  }

  const askWhetherCore = async (intent: string, file: Labelled) => {
    const score = await models.core(intent, file, answers.changes.get(file.path) ?? [])
    if (score !== undefined) answers.coreScores.set(file.path, score)
  }

  const askForCore = async (asked: Promise<string | undefined>, files: Labelled[]) => {
    const intent = await asked
    if (intent !== undefined) {
      const answered = files.map(
        (file) =>
          new Promise<void>((settle) => {
            answers.tasks.push(() =>
              askWhetherCore(intent, file).finally(() => {
                settle()
              }),
            )
          }),
      )
      runTasks()
      await Promise.all(answered)
    }
    answers.coreSettled = true
    onChange()
  }

  const askForGoal = async (title: string, description: string, files: Labelled[]) => {
    try {
      const goal = await models.goal(title, description, files, answers.changes)
      answers.goal = trustedFocus(goal)
      answers.goalNote = goalNote(goal)
    } catch (error) {
      answers.goalNote = `Jev: ${reasonOf(error)}`
    }
    answers.goalSettled = true
    onChange()
  }

  const askWhetherGenerated = async (path: string, text: string) => {
    try {
      if (await models.generated(path, text)) answers.generatedFiles.add(path)
    } finally {
      answers.generatedSettled.add(path)
    }
  }

  const mayBeGenerated = (file: Labelled, choices: Record<string, Choice>) =>
    file.status !== 'renamed' && file.group !== 'generated' && choices[file.path]?.group === undefined

  const requestGenerated = (files: Labelled[], choices: Record<string, Choice>) => {
    const candidates = files
      .filter((file) => mayBeGenerated(file, choices))
      .filter((file) => !answers.generatedRequested.has(file.path))
    candidates.forEach(({ path, text }) => {
      if (text === undefined) return
      answers.generatedRequested.add(path)
      if (text === '') answers.generatedSettled.add(path)
      else answers.tasks.push(() => askWhetherGenerated(path, text))
    })
    runTasks()
    return candidates.flatMap(({ path, text }) => (text === undefined ? [path] : []))
  }

  const foundChoice = (opened: string[], path: string, choice: Choice | undefined): Choice => {
    const group: Choice = answers.generatedFiles.has(path) ? { group: 'generated' } : {}
    const skim: Choice = answers.skimmedFiles.has(path) ? { priority: 'skim' } : {}
    const intent: Choice = opened.includes(path) ? { priority: 'review' } : {}
    return { ...group, ...skim, ...intent, ...choice }
  }

  const labelled = (files: ReadFile[], opened: string[], { settings, choices }: Context, title: string) => {
    const found = Object.fromEntries(
      [...answers.generatedFiles, ...answers.skimmedFiles.keys(), ...opened].map((path) => [
        path,
        foundChoice(opened, path, choices[path]),
      ]),
    )
    return labelsFor(files, { ...settings, choices: { ...choices, ...found } }, title, answers.goal)
  }

  const findMovedHunks = (files: Labelled[], catalogue: Description[]) => {
    const movedPriority = catalogue.find(({ label }) => label === movedCodeLabel)?.priority ?? 'skim'
    files.forEach((file) => {
      hunksOf(file.rows ?? []).forEach(({ range, lines }) => {
        const key = hunkKey(file.path, range)
        if (answers.hunksChecked.has(key)) return
        answers.hunksChecked.add(key)
        if (isMoveWithinHunk(lines.map(({ texts }) => texts)))
          answers.foundHunkLabels.set(key, movedHunkLabel(file.path, range, movedPriority))
      })
    })
  }

  const askAboutRun = async (
    title: string,
    file: Labelled,
    changes: ChangeItem[],
    range: HunkRange,
    header: string,
    diff: string,
    catalogue: Description[],
  ) => {
    const described = await models.run(title, file, changes, header, diff, catalogue)
    const run = described === undefined ? undefined : describedRun(range, described)
    if (run !== undefined) answers.describedRuns.set(file.path, [...(answers.describedRuns.get(file.path) ?? []), run])
  }

  const describeRuns = (
    title: string,
    files: Labelled[],
    catalogue: Description[],
    partsOf: (file: Labelled) => LinePart[],
  ) => {
    files.forEach((file) => {
      const rows = file.rows ?? []
      const folds = lineFolds(rows, partsOf(file))
      changedRuns(rows).forEach((run) => {
        const key = hunkKey(file.path, run.range)
        if (answers.runsRequested.has(key) || isRunFolded(run, folds)) return
        answers.runsRequested.add(key)
        const context = withContext(rows, run)
        const { header, diff } = rowsDiff(rows, context.first, context.last)
        const hunk = parseHunkHeader(header)
        // A hunk that only moves lines is hidden whole.
        if (hunk !== undefined && answers.foundHunkLabels.has(hunkKey(file.path, hunk))) return
        const changes = answers.changes.get(file.path) ?? []
        answers.tasks.push(() =>
          answers.generatedFiles.has(file.path)
            ? Promise.resolve()
            : askAboutRun(title, file, changes, run.range, header, diff, catalogue),
        )
      })
    })
    runTasks()
  }

  const plan = (pullRequest: PullRequest, context: Context, reviewer: Reviewer): Plan => {
    const { title, conversation } = pullRequest
    const { catalogue } = context.settings
    const skimmedBefore = answers.skimmedFiles.size
    const known: ReadFile[] = pullRequest.files.map((file) => ({
      ...file,
      rows: file.rows === undefined ? undefined : rowsOf(file.rows),
    }))
    const read = known.filter((file) => file.changes !== undefined)
    if (read.length !== answers.read) {
      answers.read = read.length
      answers.moves = pairMoves(read.flatMap((file) => file.changes ?? []))
      answers.changes = new Map(read.map((file) => [file.path, describeChanges(file.changes ?? [], answers.moves)]))
    }
    const asking = context.asking === true
    const intentAsked = asking && context.withIntent
    // The intent needs nothing of the files or the commits, so it is asked for before either is read.
    if (intentAsked && conversation !== undefined) answers.intent ??= askForIntent(title, conversation)
    // Until the scores are in, nothing is opened for the intent, so that no file is opened and then folded again.
    const intentKnown = context.asking !== undefined && (!intentAsked || answers.coreSettled)
    const judged = labelled(known, [], context, title)
    const opened = intentKnown ? openedByIntent(judged, answers.coreScores) : []
    const files = labelled(known, opened, context, title)
    const focus = reviewer.focus ?? answers.goal ?? defaultFocus(files)
    const sections = reviewer.showAll ? [] : arrange(files, focus)
    const arranged = new Set(sections.flatMap(({ entries }) => entries.flatMap(({ file, fold }) => (fold ? [file.path] : []))))
    const isFold = (file: Labelled) => arranged.has(file.path) && !reviewer.opened.has(file.path)
    const isFolded = (file: Labelled) => isFold(file) || reviewer.closed.has(file.path)
    const filesRead = changesRead(files)
    const readable = pullRequest.commits === 'read'
    const texts = asking && readable ? requestGenerated(files, context.choices) : []
    // A question names the file's group, so it waits until the file is known to be generated or not.
    const groupKnown = (file: Labelled) =>
      !asking || !readable || !mayBeGenerated(file, context.choices) || answers.generatedSettled.has(file.path)
    const groupsKnown = files.every(groupKnown)
    if (intentAsked && answers.intent !== undefined && filesRead && groupsKnown && !answers.coreRequested) {
      answers.coreRequested = true
      void askForCore(answers.intent, files)
    }
    if (asking && readable && filesRead && groupsKnown && conversation !== undefined && !answers.goalRequested) {
      answers.goalRequested = true
      void askForGoal(title, conversation.description, files)
    }
    const unfolded = files.filter((file) => !isFolded(file))
    if (!reviewer.showAll)
      findMovedHunks(
        unfolded.filter((file) => file.rows !== undefined && (!isParsed(file.path) || file.changes !== undefined)),
        catalogue,
      )
    // A question about a run names the parts that moved between files, so it waits until every file is read: asked earlier, the same run would be worded differently from one visit to the next.
    const movesKnown = filesRead || !readable
    const described = unfolded.filter((file) => file.rows !== undefined && movesKnown && groupKnown(file))
    const movesSkimmed = (catalogue.find(({ label }) => label === movedCodeLabel)?.priority ?? 'skim') === 'skim'
    const bodies = new Map<string, DeletedBody[]>()
    const bodiesOf = (file: Labelled) => {
      const known = bodies.get(file.path) ?? deletedBodies(file.changes ?? [], answers.moves)
      bodies.set(file.path, known)
      return known
    }
    const blocks = new Map<string, MovedLines[]>()
    const blocksOf = (file: Labelled) => {
      const known = blocks.get(file.path) ?? (movesSkimmed ? movedBlocks(file.rows ?? []) : [])
      blocks.set(file.path, known)
      return known
    }
    const partsOf = (file: Labelled): LinePart[] => [
      ...movedLines(answers.moves, file.path),
      ...bodiesOf(file),
      ...blocksOf(file),
      ...(answers.describedRuns.get(file.path) ?? []),
    ]
    if (!reviewer.showAll && asking) describeRuns(title, described, catalogue, partsOf)
    const skimLabel = (file: Labelled, range: HunkRange) => {
      // Such a hunk already shows only the signature and the closing line of what was deleted.
      const holdsBody = bodiesOf(file).some(
        ({ start, end }) => start >= range.oldStart && end < range.oldStart + range.oldLength,
      )
      if (holdsBody) return undefined
      const loaded =
        context.hunkLabels === undefined || context.comparison === undefined
          ? undefined
          : skimLabelFor(context.hunkLabels, context.comparison, file.path, range)
      const found = answers.foundHunkLabels.get(hunkKey(file.path, range))
      return loaded ?? (found?.priority === 'skim' ? found : undefined)
    }
    const hidden = new Map<string, ReturnType<typeof hiddenInRows>>()
    const hiddenIn = (file: Labelled) => {
      const known =
        hidden.get(file.path) ??
        hiddenInRows(file.rows ?? [], partsOf(file), (hunk) => skimLabel(file, hunk)?.description)
      hidden.set(file.path, known)
      return known
    }
    if (!reviewer.showAll)
      unfolded
        .filter((file) => file.rows !== undefined && !answers.skimmedFiles.has(file.path))
        .forEach((file) => {
          const { summary } = hiddenIn(file)
          if (summary === undefined) return
          answers.skimmedFiles.set(file.path, summary)
          onChange()
        })
    // A file opened by hand or for the intent is there to be read, so it is never left with everything behind bars.
    const shownWhole = (file: Labelled) =>
      answers.skimmedFiles.has(file.path) && (reviewer.opened.has(file.path) || opened.includes(file.path))
    const planned = files.map((file): FilePlan => {
      const folded = isFolded(file)
      const barred = !folded && !shownWhole(file)
      const score = answers.coreScores.get(file.path)
      const summary = answers.skimmedFiles.get(file.path)
      return {
        path: file.path,
        status: file.status,
        additions: file.additions,
        deletions: file.deletions,
        group: file.group,
        description: file.description,
        priority: file.priority,
        fold: isFold(file),
        folded,
        changes: file.priority === 'review' || !folded ? (answers.changes.get(file.path) ?? []) : [],
        note: [
          ...(score === undefined ? [] : [`intent ${score.toFixed(2)}`]),
          ...(summary === undefined ? [] : [`all changes skimmed: ${summary}`]),
        ].join(' · '),
        bars: barred
          ? [
              ...hunkBars(file.rows ?? [], (range) => skimLabel(file, range)),
              ...lineBars(file.rows ?? [], partsOf(file)),
            ]
          : [],
      }
    })
    const planOf = new Map(planned.map((file) => [file.path, file]))
    // A file the page shows no rows of, such as one marked as viewed, is counted from the diff GitHub sent, if there is one.
    const kept = files.filter((file) => !arranged.has(file.path))
    const shown = sumLines(kept)
    const out = sumLines(kept.filter((file) => !shownWhole(file)).map((file) => hiddenIn(file).lines))
    const filesAwaited = readable ? !filesRead : pullRequest.commits === 'reading'
    const answersAwaited =
      asking &&
      readable &&
      (!answers.goalSettled ||
        (intentAsked && !answers.coreSettled) ||
        answers.tasks.length > 0 ||
        answers.running > 0)
    return {
      focus,
      sections: sections.map(({ heading, entries }) => ({
        heading,
        entries: entries.flatMap(({ file, fold }) => {
          const entry = planOf.get(file.path)
          return entry === undefined ? [] : [{ file: entry, fold }]
        }),
      })),
      files: planned,
      counts: groups.map((group) => {
        const inGroup = planned.filter((file) => file.group === group)
        return { group, files: inGroup.length, folded: inGroup.filter(({ folded }) => folded).length }
      }),
      linesLeft: { additions: shown.additions - out.additions, deletions: shown.deletions - out.deletions },
      // A file found all skimmed in this pass changes its label, and with it what is asked, only in the next one.
      waiting:
        !reviewer.showAll &&
        (context.asking === undefined ||
          filesAwaited ||
          answersAwaited ||
          answers.skimmedFiles.size > skimmedBefore),
      goalNote: answers.goalNote,
      intentNote: answers.intentNote,
      decision: intentKnown ? intentDecision(judged, answers.coreScores, opened) : '',
      problem: problemNote({
        commitsUnread: pullRequest.commits === 'unread',
        unreadFiles: pullRequest.files.filter(({ unread }) => unread).length,
        unanswered: answers.unanswered,
      }),
      wanted: {
        conversation: asking && conversation === undefined,
        // The files shown open are read first.
        changes:
          reviewer.showAll || !readable
            ? []
            : [...unfolded, ...files.filter(isFolded)]
                .filter((file) => isParsed(file.path) && file.changes === undefined)
                .map(({ path }) => path),
        texts,
        diffs: movesKnown ? unfolded.flatMap(({ path, rows }) => (rows === undefined ? [path] : [])) : [],
      },
    }
  }

  return { plan }
}

export type Review = ReturnType<typeof startReview>
