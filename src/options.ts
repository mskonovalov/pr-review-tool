import {
  defaultSettings,
  formatCatalogue,
  parseCatalogue,
  parseChoices,
  parseGlobLines,
  readJson,
  type Settings,
} from './choices.ts'
import { parseHunkLabels } from './hunks.ts'
import { groupName, ruleGroups } from './labels.ts'
import {
  clearHunkLabels,
  loadAllChoices,
  loadHunkLabels,
  loadSettings,
  replaceAllChoices,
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

const fill = (settings: Settings) => {
  ruleGroups.forEach((group) => {
    ruleAreas[group].value = settings.pathRules[group].join('\n')
  })
  catalogueArea.value = formatCatalogue(settings.catalogue)
}

const ruleFields = ruleGroups.map((group) => {
  const label = document.createElement('label')
  const name = document.createElement('h3')
  name.textContent = groupName(group)
  label.append(name, ruleAreas[group])
  return label
})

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

const title = document.createElement('h1')
title.textContent = 'PR review'

document.body.append(
  title,
  section(
    'Path rules',
    'One glob per line. Groups are tried in this order and the first match wins; a test file under an infra path is an infra test; anything unmatched is production.',
    ...ruleFields,
  ),
  section('Descriptions', 'One per line: label | review, or label | skim.', catalogueArea),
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
  status,
)

void loadSettings().then(fill)
void showHunkLabels()
