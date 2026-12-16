import { groupName, groups, type FileLabels, type Group, type Priority } from './labels.ts'

export const focuses = ['feature/fix', 'refactor', 'docs', 'tests'] as const

export type Focus = (typeof focuses)[number]

export type LabelledFile = FileLabels & { path: string; additions: number; deletions: number }

export type Section<F extends LabelledFile> = {
  heading: string
  entries: { file: F; fold: boolean }[]
}

type Slot = { heading: string; promoted: boolean; matches: (file: LabelledFile) => boolean }

const refactorLabels = new Set(['moved code', 'rename or signature', 'wiring', 'type declarations'])

const groupSlot = (group: Group, promoted = false): Slot => ({
  heading: groupName(group),
  promoted,
  matches: (file) => file.group === group,
})

const prioritySlot = (group: Group, priority: Priority): Slot => ({
  heading: `${groupName(group)} · ${priority}`,
  promoted: false,
  matches: (file) => file.group === group && file.priority === priority,
})

const reviewSlots = [
  prioritySlot('production', 'review'),
  prioritySlot('infra', 'review'),
]

const tailSlots = [
  prioritySlot('production', 'skim'),
  prioritySlot('infra', 'skim'),
  groupSlot('e2e/integration tests'),
  groupSlot('unit tests'),
  groupSlot('infra tests'),
  groupSlot('docs'),
  groupSlot('tooling'),
  groupSlot('generated'),
]

const slotsFor = (focus: Focus): Slot[] => {
  switch (focus) {
    case 'feature/fix':
      return [...reviewSlots, ...tailSlots]
    case 'refactor':
      return [
        ...reviewSlots,
        {
          heading: 'Refactor',
          promoted: true,
          matches: (file) => file.description !== undefined && refactorLabels.has(file.description.label),
        },
        ...tailSlots,
      ]
    case 'docs':
      return [groupSlot('docs', true), ...reviewSlots, ...tailSlots]
    case 'tests':
      return [
        groupSlot('e2e/integration tests', true),
        groupSlot('unit tests', true),
        groupSlot('infra tests', true),
        ...reviewSlots,
        ...tailSlots,
      ]
  }
}

export const arrange = <F extends LabelledFile>(files: F[], focus: Focus): Section<F>[] => {
  const slots = slotsFor(focus)
  return slots
    .map((slot, index) => ({
      heading: slot.heading,
      entries: files
        .filter((file) => slots.findIndex((candidate) => candidate.matches(file)) === index)
        .map((file) => ({ file, fold: file.priority === 'skim' && !slot.promoted })),
    }))
    .filter((section) => section.entries.length > 0)
}

const coreScore = 0.5
const sureCoreScore = 0.8

const surelyCarries = (scores: Map<string, number>) => (file: LabelledFile) =>
  (file.group === 'production' || file.group === 'infra') &&
  file.priority === 'review' &&
  (scores.get(file.path) ?? 0) >= sureCoreScore

// While code that surely carries the intent is left to read, tests, dependencies and generated files stay folded.
export const openedByIntent = (files: LabelledFile[], scores: Map<string, number>): string[] => {
  const scoreOf = (file: LabelledFile) => scores.get(file.path) ?? 0
  const core = files.some(surelyCarries(scores)) ? [] : files.filter((file) => scoreOf(file) >= coreScore)
  if (core.length > 0 || files.length === 0 || files.some((file) => file.priority === 'review'))
    return core.map(({ path }) => path)
  return [files.reduce((best, file) => (scoreOf(file) > scoreOf(best) ? file : best)).path]
}

const namedFiles = 3

const scored = (files: LabelledFile[], scores: Map<string, number>) => {
  const names = files.slice(0, namedFiles).map((file) => {
    const score = scores.get(file.path)
    return score === undefined ? file.path : `${file.path} ${score.toFixed(2)}`
  })
  const more = files.length - namedFiles
  return more > 0 ? `${names.join(', ')} and ${String(more)} more` : names.join(', ')
}

export const intentDecision = (files: LabelledFile[], scores: Map<string, number>, opened: string[]) => {
  const code = files.filter(surelyCarries(scores))
  if (code.length > 0) return `Core: ${scored(code, scores)}. Other files fold by group.`
  const openedFiles = files.filter(({ path }) => opened.includes(path))
  if (openedFiles.length === 0) return ''
  return openedFiles.every((file) => (scores.get(file.path) ?? 0) >= coreScore)
    ? `No core code. Opened for the intent: ${scored(openedFiles, scores)}.`
    : `Every file would be folded. Opened: ${scored(openedFiles, scores)}.`
}

const focusForGroup: Record<Group, Focus> = {
  infra: 'refactor',
  'infra tests': 'tests',
  production: 'refactor',
  'e2e/integration tests': 'tests',
  'unit tests': 'tests',
  docs: 'docs',
  tooling: 'feature/fix',
  generated: 'feature/fix',
}

export const defaultFocus = (files: LabelledFile[]): Focus => {
  const hasReview = files.some(
    (file) => (file.group === 'production' || file.group === 'infra') && file.priority === 'review',
  )
  if (hasReview || files.length === 0) return 'feature/fix'
  const changedLines = (group: Group) =>
    files.filter((file) => file.group === group).reduce((sum, file) => sum + file.additions + file.deletions, 0)
  const largest = groups
    .filter((group) => files.some((file) => file.group === group))
    .reduce((best, group) => (changedLines(group) > changedLines(best) ? group : best))
  return focusForGroup[largest]
}
