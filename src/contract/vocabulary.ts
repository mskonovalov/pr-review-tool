export const groups = [
  'infra',
  'infra tests',
  'production',
  'e2e/integration tests',
  'unit tests',
  'docs',
  'tooling',
  'generated',
] as const

export type Group = (typeof groups)[number]

const groupNames: Record<Group, string> = {
  infra: 'Infra',
  'infra tests': 'Infra tests',
  production: 'Production',
  'e2e/integration tests': 'E2E / integration tests',
  'unit tests': 'Unit tests',
  docs: 'Docs',
  tooling: 'Tooling',
  generated: 'Generated',
}

export const groupName = (group: Group) => groupNames[group]

export const priorities = ['review', 'skim'] as const

export type Priority = (typeof priorities)[number]

export type Description = { label: string; priority: Priority }

export type Choice = { group?: Group; description?: string; priority?: Priority }

export type ChosenColors = Partial<Record<Group, string>>

export const focuses = ['feature/fix', 'refactor', 'docs', 'tests'] as const

export type Focus = (typeof focuses)[number]
