import {
  choicesKeyPrefix,
  defaultSettings,
  parsePullRequestChoices,
  parseSettings,
  type Choices,
  type Settings,
} from '../core/choices.ts'
import { parseGatewayToken, type GatewayToken } from './gateway.ts'
import { parseHunkLabels, serialiseHunkLabels, type HunkLabels } from '../core/hunks.ts'
import { jevAnswerKeyPrefix, oldAnswerKeys, parseStoredAnswer, recentAnswer } from '../core/models/jev.ts'
import type { Choice } from '../contract/vocabulary.ts'

const settingsKey = 'settings'
const hunkLabelsKey = 'hunkLabels'
const treeByCategoryKey = 'treeByCategory'
const gatewayUrlKey = 'gatewayUrl'
const gatewayModelKey = 'gatewayModel'
const gatewayTokenKey = 'gatewayToken'

const choicesKey = (pullRequest: string) => `${choicesKeyPrefix}${pullRequest}`

const queue = { saving: Promise.resolve() }

export const loadChoices = async (pullRequest: string): Promise<Record<string, Choice>> =>
  parsePullRequestChoices((await chrome.storage.local.get(choicesKey(pullRequest)))[choicesKey(pullRequest)])

export const loadSettings = async (): Promise<Settings> =>
  parseSettings((await chrome.storage.local.get(settingsKey))[settingsKey]) ?? defaultSettings

export const saveSettings = (settings: Settings) => chrome.storage.local.set({ [settingsKey]: settings })

const writeChoice = async (pullRequest: string, path: string, change: Choice) => {
  const current = await loadChoices(pullRequest)
  await chrome.storage.local.set({ [choicesKey(pullRequest)]: { ...current, [path]: { ...current[path], ...change } } })
}

export const saveChoice = (pullRequest: string, path: string, change: Choice) => {
  const saved = queue.saving.then(() => writeChoice(pullRequest, path, change))
  queue.saving = saved.catch(() => undefined)
  return saved
}

export const loadAllChoices = async (): Promise<Choices> =>
  Object.fromEntries(
    Object.entries(await chrome.storage.local.get(null)).flatMap(([key, value]) =>
      key.startsWith(choicesKeyPrefix) ? [[key.slice(choicesKeyPrefix.length), parsePullRequestChoices(value)]] : [],
    ),
  )

export const replaceAllChoices = async (choices: Choices) => {
  const replacement = Object.fromEntries(
    Object.entries(choices).map(([pullRequest, perPath]) => [choicesKey(pullRequest), perPath]),
  )
  await chrome.storage.local.set(replacement)
  const stale = Object.keys(await chrome.storage.local.get(null)).filter(
    (key) => key.startsWith(choicesKeyPrefix) && !(key in replacement),
  )
  await chrome.storage.local.remove(stale)
}

export const loadHunkLabels = async (): Promise<HunkLabels | undefined> =>
  parseHunkLabels((await chrome.storage.local.get(hunkLabelsKey))[hunkLabelsKey])

export const saveHunkLabels = (labels: HunkLabels) =>
  chrome.storage.local.set({ [hunkLabelsKey]: serialiseHunkLabels(labels) })

export const clearHunkLabels = () => chrome.storage.local.remove(hunkLabelsKey)

export const loadTreeByCategory = async () =>
  (await chrome.storage.local.get(treeByCategoryKey))[treeByCategoryKey] === true

export const saveTreeByCategory = (byCategory: boolean) => chrome.storage.local.set({ [treeByCategoryKey]: byCategory })

export const loadGatewayUrl = async () => {
  const url: unknown = (await chrome.storage.local.get(gatewayUrlKey))[gatewayUrlKey]
  return typeof url === 'string' ? url : ''
}

export const saveGatewayUrl = (url: string) => chrome.storage.local.set({ [gatewayUrlKey]: url })

export const loadGatewayModel = async () => {
  const model: unknown = (await chrome.storage.local.get(gatewayModelKey))[gatewayModelKey]
  return typeof model === 'string' ? model : ''
}

export const saveGatewayModel = (model: string) => chrome.storage.local.set({ [gatewayModelKey]: model })

export const loadGatewayToken = async (): Promise<GatewayToken | undefined> =>
  parseGatewayToken((await chrome.storage.session.get(gatewayTokenKey))[gatewayTokenKey])

export const saveGatewayToken = (token: GatewayToken) => chrome.storage.session.set({ [gatewayTokenKey]: token })

export const clearGatewayToken = () => chrome.storage.session.remove(gatewayTokenKey)

export const loadJevAnswer = async (key: string) =>
  parseStoredAnswer((await chrome.storage.local.get(key))[key])?.body

export const loadRecentJevAnswer = async (key: string, maxAgeMs: number) =>
  recentAnswer(parseStoredAnswer((await chrome.storage.local.get(key))[key]), Date.now(), maxAgeMs)

export const saveJevAnswer = (key: string, body: string) =>
  chrome.storage.local.set({ [key]: { at: Date.now(), body } })

export const removeOldJevAnswers = async () =>
  chrome.storage.local.remove(oldAnswerKeys(await chrome.storage.local.get(null), Date.now()))

export const onStoredChange = (listener: () => void) => {
  chrome.storage.onChanged.addListener((changes, area) => {
    // The page that stores an answer from Jev shows it itself; no other page changes with it.
    if (area === 'local' && Object.keys(changes).some((key) => !key.startsWith(jevAnswerKeyPrefix))) listener()
  })
}
