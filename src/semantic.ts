import { isRecord } from './choices.ts'
import type { LineKinds } from './linefolds.ts'

export type WorkerResult = { diff: string; lineKinds: ({ path: string } & LineKinds)[] }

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
}

export type CommitRange = { before: string; after: string }

export type ChangeKind = ChangeType | 'cosmetic'

export type ChangeItem = { kind: ChangeKind; text: string; title: string }

const parseChange = (value: unknown): SemanticChange | undefined => {
  if (!isRecord(value)) return undefined
  const { filePath, entityType, entityName, parentName, oldEntityName, startLine, endLine } = value
  const changeType = changeTypes.find((candidate) => candidate === value.changeType)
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

const topLevel = 'orphan'
const unparsedChunk = 'chunk'

const describeChange = (change: SemanticChange): ChangeItem => {
  const kind = change.changeType === 'modified' && change.cosmetic ? 'cosmetic' : change.changeType
  const name = change.entityType === topLevel ? 'top-level code' : change.name
  const was = change.oldName === undefined ? '' : ` (was ${change.oldName})`
  const subject = change.entityType === topLevel ? name : `${change.entityType.replaceAll('_', ' ')} ${name}`
  const lines = `lines ${String(change.startLine)}–${String(change.endLine)}`
  const note = kind === 'cosmetic' ? ', comments or formatting only' : ''
  return {
    kind,
    text: `${symbols[kind]} ${name}${was}`,
    title: `${change.changeType} ${subject}${was}, ${lines}${note}`,
  }
}

export const describeChanges = (changes: SemanticChange[]): ChangeItem[] =>
  changes.filter(({ entityType }) => entityType !== unparsedChunk).map(describeChange)
