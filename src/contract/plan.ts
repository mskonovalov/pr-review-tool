import type { HunkRange } from './hunk.ts'
import type { ChangeType, FileStatus, LineCounts } from './pullrequest.ts'
import type { Description, Focus, Group, Priority } from './vocabulary.ts'

export type ChangeKind = ChangeType | 'cosmetic'

export type ChangeItem = { kind: ChangeKind; text: string; title: string }

export type FileLabels = { group: Group; description: Description | undefined; priority: Priority }

export type LabelledFile = FileLabels & { path: string; additions: number; deletions: number }

export type Section<F extends LabelledFile> = {
  heading: string
  entries: { file: F; fold: boolean }[]
}

// A bar that stands for the lines it hides: a whole hunk, or the lines of a run, of a deleted body or of moved code.
export type Bar = {
  kind: 'hunk' | 'run' | 'deleted' | 'moved'
  range: HunkRange
  text: string
  title: string
}

export type FilePlan = LabelledFile & {
  status: FileStatus
  // The arrangement wants the file collapsed, and the reviewer has not opened it.
  fold: boolean
  // The file is collapsed: for the arrangement, or by the reviewer or GitHub.
  folded: boolean
  changes: ChangeItem[]
  note: string
  bars: Bar[]
}

export type GroupCount = { group: Group; files: number; folded: number }

export type Plan = {
  focus: Focus
  sections: Section<FilePlan>[]
  files: FilePlan[]
  counts: GroupCount[]
  linesLeft: LineCounts
  waiting: boolean
  goalNote: string
  intentNote: string
  decision: string
  problem: string
  // What has to be read next, each a list of paths: the semantic changes, in this order, the text and the diff of these files.
  wanted: { conversation: boolean; changes: string[]; texts: string[]; diffs: string[] }
}
