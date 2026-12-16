import type { Comparison } from '../../contract/pullrequest.ts'
import { isRecord } from '../../contract/json.ts'

export type CommitRange = { before: string; after: string }

// The whole pull request and a view of some of its commits come as two routes of the same shape.
export const changesRouteOf = (value: unknown) => {
  const payload = isRecord(value) ? value.payload : undefined
  const route = isRecord(payload)
    ? (payload.pullRequestsChangesRoute ?? payload.pullRequestsChangesWithRangeRoute)
    : undefined
  return isRecord(route) ? route : undefined
}

const parseDiffContent = (value: unknown): CommitRange | undefined => {
  if (!isRecord(value)) return undefined
  const { oldCommitOid, newCommitOid } = value
  return typeof oldCommitOid === 'string' && typeof newCommitOid === 'string'
    ? { before: oldCommitOid, after: newCommitOid }
    : undefined
}

export const parseCommitRange = (value: unknown): CommitRange | undefined => {
  const route = changesRouteOf(value)
  const contents = route !== undefined && Array.isArray(route.diffContents) ? route.diffContents : []
  return contents.map(parseDiffContent)[0]
}

// How GitHub's request for a diff names the commits shown: the head alone from the pull request's base, both ends otherwise.
export const parseDiffRange = (value: unknown): string | undefined => {
  const comparison = changesRouteOf(value)?.comparison
  const fullDiff = isRecord(comparison) ? comparison.fullDiff : undefined
  const shown = isRecord(comparison) && isRecord(comparison.selectedRange) ? comparison.selectedRange : fullDiff
  if (!isRecord(fullDiff) || !isRecord(shown)) return undefined
  const { baseOid, headOid } = shown
  if (typeof baseOid !== 'string' || typeof headOid !== 'string') return undefined
  return baseOid === fullDiff.baseOid ? headOid : `${baseOid}..${headOid}`
}

// GitHub's own request for the diffs of some files; each path is encoded twice, as GitHub does.
export const diffEntryPath = (pullRequest: string, paths: string[], range: string) => {
  const query = new URLSearchParams({ paths: paths.map(encodeURIComponent).join(','), w: '0', range })
  return `${pullRequest}/page_data/diff_entries?${query.toString()}`
}

export const parseDiffEntryRange = (value: unknown): CommitRange | undefined =>
  (Array.isArray(value) ? value : []).map(parseDiffContent)[0]

export const rawFilePath = (pullRequest: string, commit: string, path: string) =>
  `${pullRequest.replace(/\/pull\/\d+$/, '')}/raw/${commit}/${path.split('/').map(encodeURIComponent).join('/')}`

export const parseComparison = (value: unknown): Comparison | undefined => {
  const route = isRecord(value) && isRecord(value.payload) ? value.payload.pullRequestsChangesRoute : undefined
  const comparison = isRecord(route) ? route.comparison : undefined
  const fullDiff = isRecord(comparison) ? comparison.fullDiff : undefined
  if (!isRecord(fullDiff)) return undefined
  const { baseOid, headOid } = fullDiff
  return typeof baseOid === 'string' && typeof headOid === 'string' ? { base: baseOid, head: headOid } : undefined
}

export const parseHeadBranch = (value: unknown) => {
  const route = isRecord(value) && isRecord(value.payload) ? value.payload.pullRequestsLayoutRoute : undefined
  const pullRequest = isRecord(route) ? route.pullRequest : undefined
  return isRecord(pullRequest) && typeof pullRequest.headBranch === 'string' ? pullRequest.headBranch : ''
}
