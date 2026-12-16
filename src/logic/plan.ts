import type { Focus, LabelledFile, Section } from './focus.ts'
import type { HunkLabel } from './hunks.ts'
import type { Group } from './labels.ts'
import type { LineCounts, LinePart } from './linefolds.ts'
import type { FileStatus } from './pullrequest.ts'
import type { ChangeItem } from './semantic.ts'

export type FilePlan = LabelledFile & {
  status: FileStatus
  // The arrangement wants the file collapsed, and the reviewer has not opened it.
  fold: boolean
  // The file is collapsed: for the arrangement, or by the reviewer or GitHub.
  folded: boolean
  changes: ChangeItem[]
  note: string
  parts: LinePart[]
  hunks: HunkLabel[]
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
  // What has to be read before more can be asked: the description and the branch, and the text of these files.
  wanted: { conversation: boolean; texts: string[] }
}
