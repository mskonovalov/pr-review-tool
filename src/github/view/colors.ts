import { groups, type ChosenColors, type Group } from '../../contract/vocabulary.ts'

export const defaultColors: Record<Group, string> = {
  infra: '#8250df',
  'infra tests': '#9a6700',
  production: '#0969da',
  'e2e/integration tests': '#bc4c00',
  'unit tests': '#9a6700',
  docs: '#1a7f37',
  tooling: '#bf3989',
  generated: '#59636e',
}

const themeColors: Record<Group, string> = {
  infra: '--fgColor-done',
  'infra tests': '--fgColor-attention',
  production: '--fgColor-accent',
  'e2e/integration tests': '--fgColor-severe',
  'unit tests': '--fgColor-attention',
  docs: '--fgColor-success',
  tooling: '--fgColor-sponsors',
  generated: '--fgColor-muted',
}

const colorVariable = (group: Group) => `--prr-group-${String(groups.indexOf(group))}`

export const groupColor = (group: Group) => `var(${colorVariable(group)})`

const colorValue = (group: Group, chosen: ChosenColors) =>
  chosen[group] ?? `var(${themeColors[group]}, ${defaultColors[group]})`

export const colorRules = (chosen: ChosenColors) =>
  `:root { ${groups.map((group) => `${colorVariable(group)}: ${colorValue(group, chosen)};`).join(' ')} }`
