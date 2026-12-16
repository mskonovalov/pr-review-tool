import type { HunkRow } from './hunk.ts'

export const fileStatuses = ['added', 'modified', 'renamed', 'removed'] as const

export type FileStatus = (typeof fileStatuses)[number]

export type ListedFile = { path: string; status: FileStatus; additions: number; deletions: number }

// A row as the split view shows it: a hunk's header, or a line with its number and its text on each side.
export type PageRow = { left: number | undefined; right: number | undefined; header: string | undefined; texts: HunkRow }

export type LineCounts = { additions: number; deletions: number }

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

// What is known of a changed file. Each part is undefined until it is read.
export type ReviewFile = ListedFile & {
  rows: PageRow[] | undefined
  // A file whose versions could not be read has no changes and is unread.
  changes: SemanticChange[] | undefined
  unread: boolean
  // Empty when the file could not be read.
  text: string | undefined
}

export type Conversation = { description: string; branch: string }

export type PullRequest = {
  title: string
  conversation: Conversation | undefined
  // Whether the two commits of the diff shown are known: without them no file can be read.
  commits: 'reading' | 'read' | 'unread'
  files: ReviewFile[]
}

// The two ends of the whole pull request's diff.
export type Comparison = { base: string; head: string }
