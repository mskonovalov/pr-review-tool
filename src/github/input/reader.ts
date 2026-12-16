import {
  changesRouteOf,
  parseComparison,
  diffEntryPath,
  parseCommitRange,
  parseDiffEntryRange,
  parseDiffRange,
  type CommitRange,
  parseHeadBranch,
} from './pagedata.ts'
import { isRecord, readJson } from '../../contract/json.ts'
import {
  fileStatuses,
  type Comparison,
  type FileStatus,
  type LineCounts,
  type ListedFile,
  type PageRow,
} from '../../contract/pullrequest.ts'
import { collapseControl, foldableRows, parseLineCounts } from '../page/dom.ts'
import { fileBlockSelector, selectors } from '../page/selectors.ts'
import { parseDiffEntries, type DiffLine } from './copied.ts'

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

export const readRows = (block: Element): PageRow[] =>
  foldableRows(block).map(({ row, left, right, texts }) => ({
    left,
    right,
    texts,
    header: row.matches(selectors.hunkHeaderRow) ? row.textContent : undefined,
  }))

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
