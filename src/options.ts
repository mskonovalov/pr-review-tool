import {
  defaultSettings,
  formatCatalogue,
  parseCatalogue,
  parseChoices,
  parseGlobLines,
  readJson,
  type Settings,
} from './choices.ts'
import type { GatewayToken } from './gateway.ts'
import { parseHunkLabels } from './hunks.ts'
import { defaultColors, groupName, groups, ruleGroups, type ChosenColors } from './labels.ts'
import { gatewayToken, signIn } from './signin.ts'
import {
  clearGatewayToken,
  clearHunkLabels,
  loadAllChoices,
  loadGateway,
  loadHunkLabels,
  loadSettings,
  replaceAllChoices,
  saveGateway,
  saveHunkLabels,
  saveSettings,
} from './storage.ts'

const status = document.createElement('p')
status.setAttribute('role', 'status')

const showStatus = (message: string) => {
  status.textContent = message
}

const textArea = (rows: number) => {
  const area = document.createElement('textarea')
  area.rows = rows
  area.cols = 60
  return area
}

const section = (title: string, hint: string, ...content: Node[]) => {
  const element = document.createElement('section')
  const heading = document.createElement('h2')
  heading.textContent = title
  const paragraph = document.createElement('p')
  paragraph.textContent = hint
  element.append(heading, paragraph, ...content)
  return element
}

const button = (label: string, onClick: () => void) => {
  const element = document.createElement('button')
  element.type = 'button'
  element.textContent = label
  element.addEventListener('click', onClick)
  return element
}

const ruleAreas: Record<(typeof ruleGroups)[number], HTMLTextAreaElement> = {
  infra: textArea(6),
  'e2e/integration tests': textArea(6),
  'unit tests': textArea(6),
  docs: textArea(6),
  tooling: textArea(6),
  generated: textArea(6),
}
const catalogueArea = textArea(12)

const ruleFields = ruleGroups.map((group) => {
  const field = document.createElement('div')
  const name = document.createElement('h3')
  name.append(
    groupName(group),
    button('↑', () => {
      field.previousElementSibling?.before(field)
    }),
    button('↓', () => {
      field.nextElementSibling?.after(field)
    }),
  )
  ruleAreas[group].setAttribute('aria-label', groupName(group))
  field.append(name, ruleAreas[group])
  return { group, field }
})

const rules = document.createElement('div')

const colorFields = groups.map((group) => {
  const input = document.createElement('input')
  input.type = 'color'
  const label = document.createElement('label')
  label.append(input, ` ${groupName(group)}`)
  return { group, input, label }
})

const colors = document.createElement('div')
colors.className = 'colors'
colors.append(...colorFields.map(({ label }) => label))

const fill = (settings: Settings) => {
  ruleGroups.forEach((group) => {
    ruleAreas[group].value = settings.pathRules[group].join('\n')
  })
  rules.replaceChildren(
    ...settings.ruleOrder.flatMap((group) => ruleFields.find((candidate) => candidate.group === group)?.field ?? []),
  )
  colorFields.forEach(({ group, input }) => {
    input.value = settings.colors[group] ?? defaultColors[group]
  })
  catalogueArea.value = formatCatalogue(settings.catalogue)
}

const globsOf = (group: (typeof ruleGroups)[number]) => parseGlobLines(ruleAreas[group].value)

const save = async () => {
  const catalogue = parseCatalogue(catalogueArea.value)
  if (catalogue === undefined) {
    showStatus('Not saved: every description line must read "label | review" or "label | skim", and labels must differ.')
    return
  }
  await saveSettings({
    pathRules: {
      infra: globsOf('infra'),
      'e2e/integration tests': globsOf('e2e/integration tests'),
      'unit tests': globsOf('unit tests'),
      docs: globsOf('docs'),
      tooling: globsOf('tooling'),
      generated: globsOf('generated'),
    },
    ruleOrder: [...rules.children].flatMap((child) => ruleFields.find(({ field }) => field === child)?.group ?? []),
    colors: colorFields.reduce<ChosenColors>(
      (chosen, { group, input }) => (input.value === defaultColors[group] ? chosen : { ...chosen, [group]: input.value }),
      {},
    ),
    catalogue,
  })
  showStatus('Saved.')
}

const restoreDefaults = async () => {
  await saveSettings(defaultSettings)
  fill(defaultSettings)
  showStatus('Defaults restored.')
}

const exportChoices = async () => {
  const blob = new Blob([JSON.stringify(await loadAllChoices(), null, 2)], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'pr-review-choices.json'
  link.click()
  URL.revokeObjectURL(link.href)
}

const importInput = document.createElement('input')
importInput.type = 'file'
importInput.accept = 'application/json'
importInput.addEventListener('change', () => {
  void importChoices()
})

const importChoices = async () => {
  const file = importInput.files?.[0]
  if (file === undefined) return
  const choices = parseChoices(readJson(await file.text()))
  importInput.value = ''
  if (choices === undefined) {
    showStatus(`Not imported: ${file.name} is not a choices file exported from this page.`)
    return
  }
  await replaceAllChoices(choices)
  showStatus(`Imported choices for ${String(Object.keys(choices).length)} pull requests.`)
}

const hunkStatus = document.createElement('p')

const showHunkLabels = async () => {
  const labels = await loadHunkLabels()
  hunkStatus.textContent =
    labels === undefined
      ? 'No hunk labels loaded.'
      : `${String(labels.hunks.length)} hunk labels for ${labels.base.slice(0, 7)}..${labels.head.slice(0, 7)}.`
}

const hunkInput = document.createElement('input')
hunkInput.type = 'file'
hunkInput.accept = 'application/json'

const loadHunkFile = async () => {
  const file = hunkInput.files?.[0]
  if (file === undefined) return
  const labels = parseHunkLabels(readJson(await file.text()))
  hunkInput.value = ''
  if (labels === undefined) {
    showStatus(`Not loaded: ${file.name} is not a hunk label file.`)
    return
  }
  await saveHunkLabels(labels)
  await showHunkLabels()
  showStatus('Hunk labels loaded.')
}

hunkInput.addEventListener('change', () => {
  void loadHunkFile()
})

const hunkLabel = document.createElement('label')
hunkLabel.append('Load hunk labels (replaces them) ', hunkInput)

const importLabel = document.createElement('label')
importLabel.append('Import (replaces stored choices) ', importInput)

const minTokenValidityMs = 5 * 60_000

const gatewayStatus = document.createElement('p')

const gatewayField = (name: string) => {
  const input = document.createElement('input')
  const label = document.createElement('label')
  label.append(name, input)
  return { input, label }
}

const issuerField = gatewayField('Okta issuer')
const clientIdField = gatewayField('Okta client ID')

const gatewayFields = document.createElement('div')
gatewayFields.className = 'gateway'
gatewayFields.append(issuerField.label, clientIdField.label)

const showGatewayToken = (token: GatewayToken | undefined) => {
  gatewayStatus.textContent =
    token === undefined
      ? 'Not signed in.'
      : `Signed in. Token valid until ${new Date(token.expiresAt).toLocaleTimeString()}.`
}

const showGatewayFailure = (error: unknown) => {
  gatewayStatus.textContent = `Not signed in: ${error instanceof Error ? error.message : String(error)}`
}

const signInToGateway = async () => {
  const config = {
    issuer: issuerField.input.value.trim().replace(/\/+$/, ''),
    clientId: clientIdField.input.value.trim(),
  }
  if (config.issuer === '' || config.clientId === '') {
    gatewayStatus.textContent = 'Not signed in: enter the Okta issuer and the client ID.'
    return
  }
  await saveGateway(config)
  showGatewayToken(
    await signIn(config, (userCode) => {
      gatewayStatus.textContent = `Approve the sign-in in the Okta tab. Its code is ${userCode}.`
    }),
  )
}

const fillGateway = async () => {
  const config = await loadGateway()
  issuerField.input.value = config?.issuer ?? ''
  clientIdField.input.value = config?.clientId ?? ''
  showGatewayToken(config === undefined ? undefined : await gatewayToken(config, minTokenValidityMs))
}

const title = document.createElement('h1')
title.textContent = 'PR review'

document.body.append(
  title,
  section(
    'Path rules',
    'One glob per line. Groups are tried in this order and the first match wins; ↑ and ↓ move a group; a test file under an infra path is an infra test; anything unmatched is production.',
    rules,
  ),
  section('Descriptions', 'One per line: label | review, or label | skim.', catalogueArea),
  section(
    'Colours',
    "The colour of each group's file names and counts. A group left at its default follows GitHub's theme, light or dark.",
    colors,
  ),
  button('Save', () => {
    void save()
  }),
  button('Restore defaults', () => {
    void restoreDefaults()
  }),
  section(
    'Stored choices',
    'Choices made in the file headers, per repository, pull request and file path.',
    button('Export', () => {
      void exportChoices()
    }),
    importLabel,
  ),
  section(
    'Hunk labels (developer)',
    'A JSON file {"base": "<40-hex sha>", "head": "<40-hex sha>", "hunks": [{"path", "hunk": "@@ -a,b +c,d @@", "description", "priority", "reason"}]}. Skim hunks are folded only on the comparison base..head, in split view.',
    hunkStatus,
    hunkLabel,
    button('Clear hunk labels', () => {
      void clearHunkLabels().then(showHunkLabels)
    }),
  ),
  section(
    'AI Gateway',
    'Sign in through Okta to call the AI Gateway. Sign in opens Okta in a new tab; the sign-in is kept in this browser and renewed without asking again.',
    gatewayFields,
    button('Sign in', () => {
      signInToGateway().catch(showGatewayFailure)
    }),
    button('Sign out', () => {
      void clearGatewayToken().then(() => {
        showGatewayToken(undefined)
      })
    }),
    gatewayStatus,
  ),
  status,
)

void loadSettings().then(fill)
fillGateway().catch(showGatewayFailure)
void showHunkLabels()
