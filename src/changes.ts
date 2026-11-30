import type { FileChange } from '../sem-diff/out/sem_diff.js'
import { readJson } from './choices.ts'
import type { ChangedFile } from './reader.ts'
import { describeChanges, parseSemanticChanges, rawFilePath, type ChangeItem, type CommitRange } from './semantic.ts'

const readText = async (url: string) => {
  const response = await fetch(url)
  return response.ok ? response.text() : undefined
}

const readVersions = async (pullRequest: string, range: CommitRange, file: ChangedFile): Promise<FileChange[]> => {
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

const diffInWorker = (files: FileChange[]) =>
  new Promise<string>((resolve) => {
    const port = chrome.runtime.connect()
    port.onMessage.addListener((result: string) => {
      port.disconnect()
      resolve(result)
    })
    port.postMessage(files)
  })

export const readChanges = async (
  pullRequest: string,
  range: CommitRange,
  files: ChangedFile[],
): Promise<Map<string, ChangeItem[]>> => {
  const versions = (await Promise.all(files.map((file) => readVersions(pullRequest, range, file)))).flat()
  const changes = versions.length === 0 ? [] : (parseSemanticChanges(readJson(await diffInWorker(versions))) ?? [])
  return new Map(files.map((file) => [file.path, describeChanges(changes.filter((change) => change.path === file.path))]))
}
