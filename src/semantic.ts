import { isRecord } from './choices.ts'
import type { Move } from './moves.ts'

export const changeTypes = ['added', 'modified', 'deleted', 'moved', 'renamed', 'reordered'] as const

export type ChangeType = (typeof changeTypes)[number]

export type SemanticChange = {
  path: string
  changeType: ChangeType
  entityType: string
  name: string
  oldName: string | undefined
  startLine: number
  endLine: number
  cosmetic: boolean
  content: string
}

export type CommitRange = { before: string; after: string }

export type ChangeKind = ChangeType | 'cosmetic'

export type ChangeItem = { kind: ChangeKind; text: string; title: string }

const parseChange = (value: unknown): SemanticChange | undefined => {
  if (!isRecord(value)) return undefined
  const { filePath, entityType, entityName, parentName, oldEntityName, startLine, endLine } = value
  const changeType = changeTypes.find((candidate) => candidate === value.changeType)
  const content = changeType === 'deleted' ? value.beforeContent : value.afterContent
  return typeof filePath === 'string' &&
    typeof entityType === 'string' &&
    typeof entityName === 'string' &&
    typeof startLine === 'number' &&
    typeof endLine === 'number' &&
    changeType !== undefined
    ? {
        path: filePath,
        changeType,
        entityType,
        name: typeof parentName === 'string' ? `${parentName}.${entityName}` : entityName,
        oldName: typeof oldEntityName === 'string' ? oldEntityName : undefined,
        startLine,
        endLine,
        cosmetic: value.structuralChange === false,
        content: typeof content === 'string' ? content : '',
      }
    : undefined
}

export const parseSemanticChanges = (value: unknown): SemanticChange[] | undefined => {
  if (!isRecord(value) || !Array.isArray(value.changes)) return undefined
  const changes = value.changes.map(parseChange)
  return changes.every((change) => change !== undefined) ? changes : undefined
}

const parseDiffContent = (value: unknown): CommitRange | undefined => {
  if (!isRecord(value)) return undefined
  const { oldCommitOid, newCommitOid } = value
  return typeof oldCommitOid === 'string' && typeof newCommitOid === 'string'
    ? { before: oldCommitOid, after: newCommitOid }
    : undefined
}

export const parseCommitRange = (value: unknown): CommitRange | undefined => {
  const route = isRecord(value) && isRecord(value.payload) ? value.payload.pullRequestsChangesRoute : undefined
  const contents = isRecord(route) && Array.isArray(route.diffContents) ? route.diffContents : []
  return contents.map(parseDiffContent)[0]
}

// GitHub's own request for the diff of one file of the whole pull request; its path is encoded twice, as GitHub does.
export const diffEntryPath = (pullRequest: string, path: string, head: string) => {
  const query = new URLSearchParams({ paths: encodeURIComponent(path), w: '0', range: head })
  return `${pullRequest}/page_data/diff_entries?${query.toString()}`
}

export const parseDiffEntryRange = (value: unknown): CommitRange | undefined =>
  (Array.isArray(value) ? value : []).map(parseDiffContent)[0]

const parsedExtensions = '.ts .mts .cts .tsx .js .jsx .mjs .cjs .es6 .py .pyi .go .sh .hcl .tf .tfvars'.split(' ')

export const isParsed = (path: string) => {
  const extension = /\.[^./]+$/.exec(path)?.[0]
  return extension === undefined || parsedExtensions.includes(extension)
}

export const rawFilePath = (pullRequest: string, commit: string, path: string) =>
  `${pullRequest.replace(/\/pull\/\d+$/, '')}/raw/${commit}/${path.split('/').map(encodeURIComponent).join('/')}`

const symbols: Record<ChangeKind, string> = {
  added: '+',
  modified: '~',
  deleted: '−',
  moved: '⇄',
  renamed: '→',
  reordered: '↕',
  cosmetic: '≈',
}

export const topLevel = 'orphan'
export const unparsedChunk = 'chunk'

const describeChange = (change: SemanticChange, moves: Move[]): ChangeItem => {
  const kind = change.changeType === 'modified' && change.cosmetic ? 'cosmetic' : change.changeType
  const name = change.entityType === topLevel ? 'top-level code' : change.name
  const was = change.oldName === undefined ? '' : ` (was ${change.oldName})`
  const subject = change.entityType === topLevel ? name : `${change.entityType.replaceAll('_', ' ')} ${name}`
  const lines = `lines ${String(change.startLine)}–${String(change.endLine)}`
  const note = kind === 'cosmetic' ? ', comments or formatting only' : ''
  const move = moves.find(({ from, to }) => from === change || to === change)
  if (move !== undefined) {
    const other = move.to === change ? { word: 'from', path: move.from.path } : { word: 'to', path: move.to.path }
    return {
      kind: 'moved',
      text: `${symbols.moved} ${name} (${other.word} ${other.path.slice(other.path.lastIndexOf('/') + 1)})`,
      title: `moved ${subject} ${other.word} ${other.path}, ${move.edited ? 'edited' : 'unchanged'}, ${lines}`,
    }
  }
  return {
    kind,
    text: `${symbols[kind]} ${name}${was}`,
    title: `${change.changeType} ${subject}${was}, ${lines}${note}`,
  }
}

export const describeChanges = (changes: SemanticChange[], moves: Move[] = []): ChangeItem[] =>
  changes.filter(({ entityType }) => entityType !== unparsedChunk).map((change) => describeChange(change, moves))
