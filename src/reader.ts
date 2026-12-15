import { changesRouteOf, isRecord, readJson } from './choices.ts'
import { parseDiffEntries, type DiffLine } from './copied.ts'
import {
  formatHunkRows,
  parseComparison,
  parseHunkHeader,
  type Comparison,
  type HunkRange,
  type HunkRow,
} from './hunks.ts'
import { diffRowOf, type DiffRow, type LineCounts } from './linefolds.ts'
import { collapsedAction, fileBlockSelector, lineCountsPattern, selectors } from './selectors.ts'
import {
  diffEntryPath,
  parseCommitRange,
  parseDiffEntryRange,
  parseDiffRange,
  type CommitRange,
} from './semantic.ts'
import { parseHeadBranch } from './ticket.ts'

export const fileStatuses = ['added', 'modified', 'renamed', 'removed'] as const

export type FileStatus = (typeof fileStatuses)[number]

export type ListedFile = { path: string; status: FileStatus; additions: number; deletions: number }

export type ChangedFile = ListedFile & {
  block: Element
  header: Element
  collapseButton: HTMLButtonElement
  collapsed: boolean
  loaded: boolean
}

export type PageRead =
  | { kind: 'ready'; list: Element; files: ChangedFile[] }
  | { kind: 'virtualized' }
  | { kind: 'incomplete' }

const toCount = (digits: string) => Number(digits.replaceAll(',', ''))

export const parseLineCounts = (text: string): LineCounts | undefined => {
  const match = lineCountsPattern.exec(text.trim())
  return match?.[1] === undefined || match[2] === undefined
    ? undefined
    : { additions: toCount(match[1]), deletions: toCount(match[2]) }
}

const digests = new Map<string, string>()

const sha256Hex = async (text: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

const pathDigest = async (path: string) => {
  const known = digests.get(path)
  if (known !== undefined) return known
  const digest = await sha256Hex(path)
  digests.set(path, digest)
  return digest
}

const statusOf = (treeFile: Element) =>
  fileStatuses.find((status) => treeFile.querySelector(selectors.statusIcon[status]) !== null)

const lineCountsOf = (header: Element): LineCounts | undefined => {
  const counts = [...header.querySelectorAll(selectors.hiddenText)]
    .map((element) => parseLineCounts(element.textContent))
    .find((parsed) => parsed !== undefined)
  const showsDiffstat = header.querySelector(selectors.diffstat) !== null
  return counts ?? (showsDiffstat ? undefined : { additions: 0, deletions: 0 })
}

export const collapseControl = (block: Element | null) => {
  const button = block?.querySelector(selectors.collapseButton)
  return button instanceof HTMLButtonElement
    ? { collapseButton: button, collapsed: button.dataset.telemetryAction === collapsedAction }
    : undefined
}

const readFile = async (list: Element, treeFile: Element): Promise<ChangedFile[]> => {
  const path = treeFile.id
  const block = list.querySelector(fileBlockSelector(await pathDigest(path)))
  const status = statusOf(treeFile)
  const header = block?.querySelector(selectors.fileHeader) ?? null
  const counts = header === null ? undefined : lineCountsOf(header)
  const control = collapseControl(header)
  return block === null || status === undefined || header === null || counts === undefined || control === undefined
    ? []
    : [{ path, status, block, header, ...counts, ...control, loaded: block.querySelector(selectors.loadedDiff) !== null }]
}

const inPageOrder = (first: ChangedFile, second: ChangedFile) =>
  first.block.compareDocumentPosition(second.block) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1

export const readPage = async (root: Document): Promise<PageRead> => {
  if (root.querySelector(selectors.virtualizedList) !== null) return { kind: 'virtualized' }
  const tree = root.querySelector(selectors.fileTree)
  const list = root.querySelector(selectors.progressiveList)
  if (tree === null || list === null) return { kind: 'incomplete' }
  const treeFiles = [...tree.querySelectorAll(selectors.treeFile)]
  const files = (await Promise.all(treeFiles.map((treeFile) => readFile(list, treeFile)))).flat()
  const blockCount = list.querySelectorAll(selectors.fileBlock).length
  return treeFiles.length > 0 && files.length === treeFiles.length && blockCount === treeFiles.length
    ? { kind: 'ready', list, files: files.toSorted(inPageOrder) }
    : { kind: 'incomplete' }
}

export type PageHunk = { header: Element; range: HunkRange; rows: number; lineRows: Element[] }

export const readHunks = (block: Element): PageHunk[] => {
  const table = block.querySelector(selectors.diffTable)
  if (!(table instanceof HTMLTableElement) || table.querySelector(selectors.splitRow) === null) return []
  const rows = [...table.rows]
  const headers = rows.flatMap((row, index) => (row.matches(selectors.hunkHeaderRow) ? [{ row, index }] : []))
  return headers.flatMap(({ row, index }, position) => {
    const range = parseHunkHeader(row.textContent)
    const end = headers[position + 1]?.index ?? rows.length
    const lineRows = rows.slice(index + 1, end).filter((candidate) => candidate.matches(selectors.lineRow))
    return range === undefined ? [] : [{ header: row, range, rows: lineRows.length, lineRows }]
  })
}

const readHunkRow = (row: Element): HunkRow => ({
  left: row.querySelector(selectors.textCell.left)?.textContent,
  right: row.querySelector(selectors.textCell.right)?.textContent,
})

export const readHunkRows = (rows: Element[]): HunkRow[] => rows.map(readHunkRow)

export type PageDiffRow = DiffRow & { row: Element; texts: HunkRow }

const lineNumberOf = (row: Element, side: 'left' | 'right') => {
  const digits = row.querySelector(selectors.lineNumberCell[side])?.getAttribute('data-line-number') ?? undefined
  return digits === undefined ? undefined : Number(digits)
}

const readDiffRow = (row: Element): PageDiffRow => {
  const noLine = { left: undefined, right: undefined, changed: false, blank: false }
  if (!row.matches(selectors.lineRow)) return { row, texts: { left: undefined, right: undefined }, ...noLine }
  const texts = readHunkRow(row)
  return { row, texts, ...diffRowOf(lineNumberOf(row, 'left'), lineNumberOf(row, 'right'), texts) }
}

export const readDiffRows = (block: Element): PageDiffRow[] => {
  const table = block.querySelector(selectors.diffTable)
  if (!(table instanceof HTMLTableElement)) return []
  // A row with a line number on both sides is unchanged or changed, and only split view shows which.
  const readable = table.querySelector(selectors.splitRow) !== null || table.querySelector(selectors.twoSidedRow) === null
  return readable ? [...table.rows].map(readDiffRow) : []
}

// The counter is the element around the hidden text that spells the counts out.
export const readPullRequestCounter = (root: Document) =>
  [...root.querySelectorAll(selectors.pullRequestLineCounts)].flatMap((spelled) => {
    const counts = parseLineCounts(spelled.textContent)
    return counts === undefined || spelled.parentElement === null ? [] : [{ counter: spelled.parentElement, counts }]
  })[0]

export const readTitle = (root: Document) => root.querySelector(selectors.pullRequestTitle)?.textContent ?? ''

export const readDescription = (root: Document) =>
  root.querySelector(selectors.pullRequestDescription)?.textContent.trim() ?? ''

export const readHeadBranch = (root: Document) => {
  const data = root.querySelector(selectors.embeddedData)?.textContent
  return data === undefined ? '' : parseHeadBranch(readJson(data))
}

export const readPageCopy = async (url: string) =>
  new DOMParser().parseFromString(await (await fetch(url)).text(), 'text/html')

export const readComparison = (root: Document): Comparison | undefined => {
  const data = root.querySelector(selectors.embeddedData)?.textContent
  return data === undefined ? undefined : parseComparison(readJson(data))
}

export const readCommitRange = (root: Document): CommitRange | undefined => {
  const data = root.querySelector(selectors.embeddedData)?.textContent
  return data === undefined ? undefined : parseCommitRange(readJson(data))
}

const changeTypes = new Map<string, FileStatus>([
  ['ADDED', 'added'],
  ['MODIFIED', 'modified'],
  ['RENAMED', 'renamed'],
  ['REMOVED', 'removed'],
])

const parseListedFile = (value: unknown): ListedFile[] => {
  if (!isRecord(value)) return []
  const { path, changeType, linesAdded, linesDeleted } = value
  const status = typeof changeType === 'string' ? changeTypes.get(changeType) : undefined
  return typeof path === 'string' &&
    status !== undefined &&
    typeof linesAdded === 'number' &&
    typeof linesDeleted === 'number'
    ? [{ path, status, additions: linesAdded, deletions: linesDeleted }]
    : []
}

// A list with a file that cannot be read, or one the page will not show whole, is no list: the page would not be arranged either.
export const parseFileList = (value: unknown): ListedFile[] | undefined => {
  const route = changesRouteOf(value)
  if (route === undefined || !Array.isArray(route.diffSummaries) || route.virtualizeDiffEntries === true) return undefined
  const files = route.diffSummaries.flatMap(parseListedFile)
  return files.length === route.diffSummaries.length ? files : undefined
}

export const readFileList = (root: Document): ListedFile[] | undefined => {
  const data = root.querySelector(selectors.embeddedData)?.textContent
  return data === undefined ? undefined : parseFileList(readJson(data))
}

// GitHub leaves the diffs, and the commits with them, out of the page data when it expects the browser to hold them already.
export const readCommitRangeOf = async (root: Document, pullRequest: string): Promise<CommitRange | undefined> => {
  const inData = readCommitRange(root)
  const data = root.querySelector(selectors.embeddedData)?.textContent
  const range = data === undefined ? undefined : parseDiffRange(readJson(data))
  const first = readFileList(root)?.[0]
  if (inData !== undefined || range === undefined || first === undefined) return inData
  const response = await fetch(diffEntryPath(pullRequest, [first.path], range), {
    headers: { 'x-requested-with': 'XMLHttpRequest' },
  })
  return response.ok ? parseDiffEntryRange(readJson(await response.text())) : undefined
}

export const readDiffRange = (root: Document) => {
  const data = root.querySelector(selectors.embeddedData)?.textContent
  return data === undefined ? undefined : parseDiffRange(readJson(data))
}

export const readDiffs = (root: Document): Map<string, DiffLine[]> => {
  const data = root.querySelector(selectors.embeddedData)?.textContent
  return parseDiffEntries(data === undefined ? undefined : changesRouteOf(readJson(data))?.diffContents)
}

export const readDiffEntries = async (pullRequest: string, paths: string[], range: string) => {
  const response = await fetch(diffEntryPath(pullRequest, paths, range), {
    headers: { 'x-requested-with': 'XMLHttpRequest' },
  })
  return parseDiffEntries(response.ok ? readJson(await response.text()) : undefined)
}

export const readRowsAsDiff = (rows: PageDiffRow[], first: number, last: number) => ({
  header: rows.slice(0, first).findLast(({ row }) => row.matches(selectors.hunkHeaderRow))?.row.textContent ?? '',
  diff: formatHunkRows(readHunkRows(rows.slice(first, last + 1).map(({ row }) => row))),
})

export const readHunkRangeAt = (rows: PageDiffRow[], index: number) => {
  const header = rows.slice(0, index).findLast(({ row }) => row.matches(selectors.hunkHeaderRow))?.row.textContent
  return header === undefined ? undefined : parseHunkHeader(header)
}
