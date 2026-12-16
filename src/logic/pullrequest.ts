import type { HunkRow } from './hunks.ts'
import type { DiffRow } from './linefolds.ts'
import type { SemanticChange } from './semantic.ts'

export const fileStatuses = ['added', 'modified', 'renamed', 'removed'] as const

export type FileStatus = (typeof fileStatuses)[number]

export type ListedFile = { path: string; status: FileStatus; additions: number; deletions: number }

// A row as the split view shows it: a hunk's header, or a line with the text of each side.
export type Row = DiffRow & { header: string | undefined; texts: HunkRow }

// What is known of a changed file. Each part is undefined until it is read.
export type ReviewFile = ListedFile & {
  rows: Row[] | undefined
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
