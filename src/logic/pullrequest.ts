export const fileStatuses = ['added', 'modified', 'renamed', 'removed'] as const

export type FileStatus = (typeof fileStatuses)[number]

export type ListedFile = { path: string; status: FileStatus; additions: number; deletions: number }
