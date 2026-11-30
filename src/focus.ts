import { groups, type FileLabels, type Group, type Priority } from './labels.ts'

export const focuses = ['feature/fix', 'refactor', 'docs', 'tests'] as const

export type Focus = (typeof focuses)[number]

export type LabelledFile = FileLabels & { path: string; additions: number; deletions: number }

export type Section<F extends LabelledFile> = {
  heading: string
  entries: { file: F; fold: boolean }[]
}

type Slot = { heading: string; promoted: boolean; matches: (file: LabelledFile) => boolean }

const refactorLabels = new Set(['moved code', 'rename or signature', 'wiring', 'type declarations'])

const groupSlot = (heading: string, group: Group, promoted = false): Slot => ({
  heading,
  promoted,
  matches: (file) => file.group === group,
})

const prioritySlot = (heading: string, group: Group, priority: Priority): Slot => ({
  heading,
  promoted: false,
  matches: (file) => file.group === group && file.priority === priority,
})

const reviewSlots = [
  prioritySlot('Production · review', 'production', 'review'),
  prioritySlot('Infra · review', 'infra', 'review'),
]

const tailSlots = [
  prioritySlot('Production · skim', 'production', 'skim'),
  prioritySlot('Infra · skim', 'infra', 'skim'),
  groupSlot('E2E / integration tests', 'e2e/integration tests'),
  groupSlot('Unit tests', 'unit tests'),
  groupSlot('Infra tests', 'infra tests'),
  groupSlot('Docs', 'docs'),
  groupSlot('Generated', 'generated'),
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
      return [groupSlot('Docs', 'docs', true), ...reviewSlots, ...tailSlots]
    case 'tests':
      return [
        groupSlot('E2E / integration tests', 'e2e/integration tests', true),
        groupSlot('Unit tests', 'unit tests', true),
        groupSlot('Infra tests', 'infra tests', true),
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

const focusForGroup: Record<Group, Focus> = {
  infra: 'refactor',
  'infra tests': 'tests',
  production: 'refactor',
  'e2e/integration tests': 'tests',
  'unit tests': 'tests',
  docs: 'docs',
  generated: 'feature/fix',
}

export const defaultFocus = (files: LabelledFile[]): Focus => {
  const hasReview = files.some(
    (file) => (file.group === 'production' || file.group === 'infra') && file.priority === 'review',
  )
  if (hasReview || files.length === 0) return 'feature/fix'
  const changedLines = (group: Group) =>
    files.filter((file) => file.group === group).reduce((sum, file) => sum + file.additions + file.deletions, 0)
  const largest = groups.reduce((best, group) => (changedLines(group) > changedLines(best) ? group : best))
  return focusForGroup[largest]
}
