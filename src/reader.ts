import { fileBlockSelector, lineCountsPattern, selectors } from './selectors.ts'

export const fileStatuses = ['added', 'modified', 'renamed', 'removed'] as const

export type FileStatus = (typeof fileStatuses)[number]

export type ChangedFile = {
  path: string
  status: FileStatus
  additions: number
  deletions: number
  block: Element
}

export type PageRead =
  | { kind: 'ready'; list: Element; files: ChangedFile[] }
  | { kind: 'virtualized' }
  | { kind: 'incomplete' }

type LineCounts = { additions: number; deletions: number }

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

const readFile = async (list: Element, treeFile: Element): Promise<ChangedFile[]> => {
  const path = treeFile.id
  const block = list.querySelector(fileBlockSelector(await pathDigest(path)))
  const status = statusOf(treeFile)
  const header = block?.querySelector(selectors.fileHeader) ?? null
  const counts = header === null ? undefined : lineCountsOf(header)
  return block === null ||
    status === undefined ||
    counts === undefined ||
    block.querySelector(selectors.collapseButton) === null
    ? []
    : [{ path, status, block, ...counts }]
}

export const readPage = async (root: Document): Promise<PageRead> => {
  if (root.querySelector(selectors.virtualizedList) !== null) return { kind: 'virtualized' }
  const tree = root.querySelector(selectors.fileTree)
  const list = root.querySelector(selectors.progressiveList)
  if (tree === null || list === null) return { kind: 'incomplete' }
  const treeFiles = [...tree.querySelectorAll(selectors.treeFile)]
  const files = (await Promise.all(treeFiles.map((treeFile) => readFile(list, treeFile)))).flat()
  const blockCount = list.querySelectorAll(selectors.fileBlock).length
  return treeFiles.length > 0 && files.length === treeFiles.length && blockCount === treeFiles.length
    ? { kind: 'ready', list, files }
    : { kind: 'incomplete' }
}
