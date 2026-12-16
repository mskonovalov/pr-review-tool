import type { FileLabels } from '../../contract/plan.ts'
import type { Group } from '../../contract/vocabulary.ts'

const categoryOrder: Group[] = [
  'infra',
  'production',
  'tooling',
  'generated',
  'infra tests',
  'e2e/integration tests',
  'unit tests',
  'docs',
]

const openByDefault: Group[] = ['infra', 'production']

export type Category<F> = { group: Group; files: F[]; open: boolean }

export const categories = <F extends FileLabels>(files: F[], toggled: Set<Group>): Category<F>[] =>
  categoryOrder
    .map((group) => {
      const inGroup = files.filter((file) => file.group === group)
      return {
        group,
        files: [
          ...inGroup.filter((file) => file.priority === 'review'),
          ...inGroup.filter((file) => file.priority === 'skim'),
        ],
        open: openByDefault.includes(group) !== toggled.has(group),
      }
    })
    .filter((category) => category.files.length > 0)
