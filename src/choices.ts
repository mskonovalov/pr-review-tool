import {
  catalogue,
  defaultPathRules,
  groups,
  priorities,
  ruleGroups,
  type Choice,
  type ChosenColors,
  type Description,
  type PathRules,
  type RuleGroup,
} from './labels.ts'
import { changesPath, pullRequestPagePath } from './selectors.ts'

export type Choices = Record<string, Record<string, Choice>>

export type Settings = { pathRules: PathRules; ruleOrder: RuleGroup[]; colors: ChosenColors; catalogue: Description[] }

export const defaultSettings: Settings = { pathRules: defaultPathRules, ruleOrder: [...ruleGroups], colors: {}, catalogue }

export const choicesKeyPrefix = 'choices '

export const pullRequestKey = (pathname: string) => changesPath.exec(pathname)?.[0].replace(/\/changes\/?$/, '')

export const pullRequestOf = (pathname: string) => pullRequestPagePath.exec(pathname)?.[0]

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// The whole pull request and a view of some of its commits come as two routes of the same shape.
export const changesRouteOf = (value: unknown) => {
  const payload = isRecord(value) ? value.payload : undefined
  const route = isRecord(payload)
    ? (payload.pullRequestsChangesRoute ?? payload.pullRequestsChangesWithRangeRoute)
    : undefined
  return isRecord(route) ? route : undefined
}

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string')

const parseChoice = (value: unknown): Choice | undefined => {
  if (!isRecord(value)) return undefined
  const group = groups.find((candidate) => candidate === value.group)
  const priority = priorities.find((candidate) => candidate === value.priority)
  const description = typeof value.description === 'string' ? value.description : undefined
  const valid =
    (value.group === undefined || group !== undefined) &&
    (value.priority === undefined || priority !== undefined) &&
    (value.description === undefined || description !== undefined)
  return valid
    ? {
        ...(group === undefined ? {} : { group }),
        ...(description === undefined ? {} : { description }),
        ...(priority === undefined ? {} : { priority }),
      }
    : undefined
}

const parseEntries = <T>(value: unknown, parseValue: (item: unknown) => T | undefined) => {
  if (!isRecord(value)) return undefined
  const entries = Object.entries(value).map(([key, item]) => [key, parseValue(item)] as const)
  return entries.every(([, parsed]) => parsed !== undefined)
    ? Object.fromEntries(entries.flatMap(([key, parsed]) => (parsed === undefined ? [] : [[key, parsed]])))
    : undefined
}

export const parseChoices = (value: unknown): Choices | undefined =>
  parseEntries(value, (perPullRequest) => parseEntries(perPullRequest, parseChoice))

export const parsePullRequestChoices = (value: unknown): Record<string, Choice> =>
  Object.fromEntries(
    Object.entries(isRecord(value) ? value : {}).flatMap(([path, item]) => {
      const choice = parseChoice(item)
      return choice === undefined ? [] : [[path, choice]]
    }),
  )

const distinctLabels = (descriptions: Description[]) =>
  new Set(descriptions.map(({ label }) => label)).size === descriptions.length

const parseDescription = (value: unknown): Description | undefined => {
  if (!isRecord(value) || typeof value.label !== 'string' || value.label.trim() === '') return undefined
  const priority = priorities.find((candidate) => candidate === value.priority)
  return priority === undefined ? undefined : { label: value.label, priority }
}

const parsePathRules = (value: unknown): PathRules | undefined => {
  if (!isRecord(value)) return undefined
  const infra = value.infra
  const e2e = value['e2e/integration tests']
  const unit = value['unit tests']
  const docs = value.docs
  const tooling = value.tooling
  const generated = value.generated
  return isStringList(infra) &&
    isStringList(e2e) &&
    isStringList(unit) &&
    isStringList(docs) &&
    isStringList(tooling) &&
    isStringList(generated)
    ? { infra, 'e2e/integration tests': e2e, 'unit tests': unit, docs, tooling, generated }
    : undefined
}

const parseRuleOrder = (value: unknown): RuleGroup[] | undefined => {
  if (value === undefined) return defaultSettings.ruleOrder
  if (!Array.isArray(value)) return undefined
  const order = value.flatMap((item: unknown) => ruleGroups.find((group) => group === item) ?? [])
  return value.length === ruleGroups.length && new Set(order).size === ruleGroups.length ? order : undefined
}

const hexColor = /^#[0-9a-f]{6}$/

const parseColors = (value: unknown): ChosenColors | undefined => {
  if (value === undefined) return defaultSettings.colors
  if (!isRecord(value)) return undefined
  const chosen = groups.flatMap((group) => {
    const color = value[group]
    return typeof color === 'string' && hexColor.test(color) ? [{ group, color }] : []
  })
  return chosen.length === Object.keys(value).length
    ? chosen.reduce<ChosenColors>((colors, { group, color }) => ({ ...colors, [group]: color }), {})
    : undefined
}

export const parseSettings = (value: unknown): Settings | undefined => {
  if (!isRecord(value) || !Array.isArray(value.catalogue)) return undefined
  const pathRules = parsePathRules(value.pathRules)
  const ruleOrder = parseRuleOrder(value.ruleOrder)
  const colors = parseColors(value.colors)
  const descriptions = value.catalogue.map(parseDescription)
  return pathRules !== undefined &&
    ruleOrder !== undefined &&
    colors !== undefined &&
    descriptions.every((description) => description !== undefined) &&
    distinctLabels(descriptions)
    ? { pathRules, ruleOrder, colors, catalogue: descriptions }
    : undefined
}

export const readJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

export const parseGlobLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')

export const formatCatalogue = (descriptions: Description[]) =>
  descriptions.map(({ label, priority }) => `${label} | ${priority}`).join('\n')

export const parseCatalogue = (text: string): Description[] | undefined => {
  const descriptions = parseGlobLines(text).map((line) => {
    const separator = line.lastIndexOf('|')
    return separator === -1
      ? undefined
      : parseDescription({ label: line.slice(0, separator).trim(), priority: line.slice(separator + 1).trim() })
  })
  return descriptions.every((description) => description !== undefined) && distinctLabels(descriptions)
    ? descriptions
    : undefined
}
