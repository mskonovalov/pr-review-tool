import { defaultSettings, parseChoices, parseSettings, type Choices, type Settings } from './choices.ts'
import type { Choice } from './labels.ts'

const choicesKey = 'choices'
const settingsKey = 'settings'

export const loadChoices = async (): Promise<Choices> =>
  parseChoices((await chrome.storage.local.get(choicesKey))[choicesKey]) ?? {}

export const loadSettings = async (): Promise<Settings> =>
  parseSettings((await chrome.storage.local.get(settingsKey))[settingsKey]) ?? defaultSettings

export const saveChoices = (choices: Choices) => chrome.storage.local.set({ [choicesKey]: choices })

export const saveSettings = (settings: Settings) => chrome.storage.local.set({ [settingsKey]: settings })

export const saveChoice = async (pullRequest: string, path: string, change: Choice) => {
  const choices = await loadChoices()
  const forPullRequest = choices[pullRequest] ?? {}
  await saveChoices({ ...choices, [pullRequest]: { ...forPullRequest, [path]: { ...forPullRequest[path], ...change } } })
}

export const onStoredChange = (listener: () => void) => {
  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === 'local') listener()
  })
}
