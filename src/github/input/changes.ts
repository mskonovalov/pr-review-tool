import type { FileChange } from '../../../sem-diff/out/sem_diff.js'
import { readJson } from '../../logic/json.ts'
import type { ListedFile } from '../../logic/pullrequest.ts'
import { parseSemanticChanges, type SemanticChange } from '../../logic/semantic.ts'
import { rawFilePath, type CommitRange } from './pagedata.ts'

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

const diffInWorker = (files: FileChange[]) =>
  new Promise<string>((resolve) => {
    const port = chrome.runtime.connect()
    port.onMessage.addListener((result: string) => {
      port.disconnect()
      resolve(result)
    })
    port.postMessage(files)
  })

export type ReadChanges = { changes: Map<string, SemanticChange[]>; unread: string[] }

const readVersionsOf = async (pullRequest: string, range: CommitRange, files: ListedFile[]): Promise<ReadChanges> => {
  const versions = (await Promise.all(files.map((file) => readVersions(pullRequest, range, file)))).flat()
  const changes = versions.length === 0 ? [] : (parseSemanticChanges(readJson(await diffInWorker(versions))) ?? [])
  return {
    changes: new Map(files.map((file) => [file.path, changes.filter((change) => change.path === file.path)])),
    unread: files
      .filter((file) => file.status !== 'renamed' && versions.every((version) => version.path !== file.path))
      .map(({ path }) => path),
  }
}

// A read that fails altogether leaves its files unread and named as such, not the page waiting for them.
export const readChanges = (pullRequest: string, range: CommitRange, files: ListedFile[]): Promise<ReadChanges> =>
  readVersionsOf(pullRequest, range, files).catch(() => ({
    changes: new Map(files.map((file) => [file.path, []])),
    unread: files.map(({ path }) => path),
  }))
