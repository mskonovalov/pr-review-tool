import type { Conversation, ListedFile, PullRequest, Row } from '../../logic/pullrequest.ts'
import { isParsed, type SemanticChange } from '../../logic/semantic.ts'
import { readChanges, readText, type Differ } from './changes.ts'
import { copiedRows } from './copied.ts'
import { rawFilePath, type CommitRange } from './pagedata.ts'
import {
  readCommitRangeOf,
  readDescription,
  readDiffEntries,
  readDiffRange,
  readDiffs,
  readFileList,
  readHeadBranch,
  readPageCopy,
} from './reader.ts'

const filesReadTogether = 8
const diffsReadTogether = 10
const textsReadTogether = 16

// What was read of a pull request at one pair of commits.
export type Read = {
  range: CommitRange | undefined
  shown: Map<string, CommitRange>
  listRequested: boolean
  list: { files: ListedFile[]; range: CommitRange; diffRange: string | undefined } | undefined
  copies: Map<string, Row[]>
  diffsRequested: Set<string>
  diffsAwaited: number
  changesRequested: Set<string>
  changes: Map<string, SemanticChange[]>
  unread: Set<string>
  textsRequested: Set<string>
  texts: Map<string, string>
  conversationRequested: boolean
  conversation: Conversation | undefined
}

export const newRead = (): Read => ({
  range: undefined,
  shown: new Map(),
  listRequested: false,
  list: undefined,
  copies: new Map(),
  diffsRequested: new Set(),
  diffsAwaited: 0,
  changesRequested: new Set(),
  changes: new Map(),
  unread: new Set(),
  textsRequested: new Set(),
  texts: new Map(),
  conversationRequested: false,
  conversation: undefined,
})

const inTurn = <T>(items: T[], together: number) =>
  Array.from({ length: Math.ceil(items.length / together) }, (_, index) =>
    items.slice(index * together, (index + 1) * together),
  )

const readChangesInTurn = async (
  read: Read,
  pullRequest: string,
  range: CommitRange,
  files: ListedFile[],
  diff: Differ,
  onChange: () => void,
) => {
  for (const batch of inTurn(files, filesReadTogether)) {
    const { changes, unread } = await readChanges(pullRequest, range, batch, diff)
    changes.forEach((list, path) => read.changes.set(path, list))
    unread.forEach((path) => read.unread.add(path))
    onChange()
  }
}

export const requestChanges = (
  read: Read,
  pullRequest: string,
  range: CommitRange,
  files: ListedFile[],
  diff: Differ,
  onChange: () => void,
) => {
  const wanted = files.filter((file) => isParsed(file.path) && !read.changesRequested.has(file.path))
  if (wanted.length === 0) return
  wanted.forEach((file) => {
    read.changesRequested.add(file.path)
  })
  void readChangesInTurn(read, pullRequest, range, wanted, diff, onChange)
}

// Another page of the pull request holds none of this, so it is read from a copy of Files changed.
export const requestList = (read: Read, pullRequest: string, onChange: () => void) => {
  if (read.listRequested) return
  read.listRequested = true
  void readPageCopy(`${pullRequest}/changes`).then(async (copy) => {
    const files = readFileList(copy)
    const range = await readCommitRangeOf(copy, pullRequest)
    read.list = files === undefined || range === undefined ? undefined : { files, range, diffRange: readDiffRange(copy) }
    readDiffs(copy).forEach((lines, path) => read.copies.set(path, copiedRows(lines)))
    onChange()
  })
}

// GitHub leaves some diffs, at times all of them, out of the page; its own request for them brings the rest.
export const requestDiffs = (read: Read, pullRequest: string, range: string, paths: string[], onChange: () => void) => {
  const wanted = paths.filter((path) => !read.copies.has(path) && !read.diffsRequested.has(path))
  wanted.forEach((path) => read.diffsRequested.add(path))
  inTurn(wanted, diffsReadTogether).forEach((batch) => {
    read.diffsAwaited += 1
    void readDiffEntries(pullRequest, batch, range)
      .then((diffs) => {
        diffs.forEach((lines, path) => read.copies.set(path, copiedRows(lines)))
      })
      .finally(() => {
        read.diffsAwaited -= 1
        onChange()
      })
  })
}

const readTextsInTurn = async (
  read: Read,
  pullRequest: string,
  range: CommitRange,
  files: ListedFile[],
  onChange: () => void,
) => {
  for (const batch of inTurn(files, textsReadTogether)) {
    const texts = await Promise.all(
      batch.map((file) =>
        readText(rawFilePath(pullRequest, file.status === 'removed' ? range.before : range.after, file.path)).catch(
          () => undefined,
        ),
      ),
    )
    batch.forEach((file, index) => read.texts.set(file.path, texts[index] ?? ''))
    onChange()
  }
}

export const requestTexts = (
  read: Read,
  pullRequest: string,
  range: CommitRange,
  files: ListedFile[],
  onChange: () => void,
) => {
  const wanted = files.filter((file) => !read.textsRequested.has(file.path))
  if (wanted.length === 0) return
  wanted.forEach((file) => {
    read.textsRequested.add(file.path)
  })
  void readTextsInTurn(read, pullRequest, range, wanted, onChange)
}

// The description is only on the conversation page; a pull request whose page cannot be read is taken to have none.
export const requestConversation = (read: Read, pullRequest: string, onChange: () => void) => {
  if (read.conversationRequested) return
  read.conversationRequested = true
  void readPageCopy(pullRequest)
    .then((copy) => ({ description: readDescription(copy), branch: readHeadBranch(copy) }))
    .catch(() => ({ description: '', branch: '' }))
    .then((conversation) => {
      read.conversation = conversation
      onChange()
    })
}

// A file's rows are those of the page when it shows them, of GitHub's copy otherwise.
export const pullRequestRead = (
  read: Read,
  title: string,
  commits: PullRequest['commits'],
  files: (ListedFile & { rows: Row[] | undefined })[],
): PullRequest => ({
  title,
  conversation: read.conversation,
  commits,
  files: files.map(({ path, status, additions, deletions, rows }) => ({
    path,
    status,
    additions,
    deletions,
    rows: rows ?? read.copies.get(path),
    changes: read.changes.get(path),
    unread: read.unread.has(path),
    text: read.texts.get(path),
  })),
})
