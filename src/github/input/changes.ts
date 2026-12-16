import type { FileChange } from '../../../sem-diff/out/sem_diff.js'
import { isRecord, readJson } from '../../contract/json.ts'
import { changeTypes, type ListedFile, type SemanticChange } from '../../contract/pullrequest.ts'
import { rawFilePath, type CommitRange } from './pagedata.ts'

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

export const readText = async (url: string) => {
  const response = await fetch(url)
  return response.ok ? response.text() : undefined
}

const readVersions = async (pullRequest: string, range: CommitRange, file: ListedFile): Promise<FileChange[]> => {
  if (file.status === 'renamed') return []
  const [before, after] = await Promise.all([
    file.status === 'added' ? undefined : readText(rawFilePath(pullRequest, range.before, file.path)),
    file.status === 'removed' ? undefined : readText(rawFilePath(pullRequest, range.after, file.path)),
  ])
  const unread = (file.status !== 'added' && before === undefined) || (file.status !== 'removed' && after === undefined)
  return unread
    ? []
    : [{ path: file.path, ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) }]
}

// The semantic diff of some files, as the JSON text the differ gives.
export type Differ = (files: FileChange[]) => Promise<string>

export type ReadChanges = { changes: Map<string, SemanticChange[]>; unread: string[] }

const readVersionsOf = async (
  pullRequest: string,
  range: CommitRange,
  files: ListedFile[],
  diff: Differ,
): Promise<ReadChanges> => {
  const versions = (await Promise.all(files.map((file) => readVersions(pullRequest, range, file)))).flat()
  const changes = versions.length === 0 ? [] : (parseSemanticChanges(readJson(await diff(versions))) ?? [])
  return {
    changes: new Map(files.map((file) => [file.path, changes.filter((change) => change.path === file.path)])),
    unread: files
      .filter((file) => file.status !== 'renamed' && versions.every((version) => version.path !== file.path))
      .map(({ path }) => path),
  }
}

// A read that fails altogether leaves its files unread and named as such, not the page waiting for them.
export const readChanges = (
  pullRequest: string,
  range: CommitRange,
  files: ListedFile[],
  diff: Differ,
): Promise<ReadChanges> =>
  readVersionsOf(pullRequest, range, files, diff).catch(() => ({
    changes: new Map(files.map((file) => [file.path, []])),
    unread: files.map(({ path }) => path),
  }))
