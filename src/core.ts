import { isRecord, readJson } from './choices.ts'

export type FileDiff = { path: string; diff: string }

export type CoreChange = { change: string; files: string[] }

export const chatPath = '/v1/chat/completions'

const maxDescriptionLength = 4_000
const maxFileDiffLength = 8_000
const maxStateLength = 200_000
const maxAnswerTokens = 8_000

const instructions = `You read a GitHub pull request for a code reviewer. Work out what the pull request sets out to do, going by its title, its description and its diffs. Then pick the core files: the files where that change itself is made, which the reviewer must read to check it.

Leave out files that only follow from the change, such as lock files, generated files, changelogs, snapshots and mechanical updates, unless the pull request is about them. If it updates a dependency, the manifest that sets the version is core. If it changes documentation, those documents are core. If it fixes a test, that test is core.

Answer with JSON only, no other text, in this shape:
{"change": "<one sentence of at most 25 words saying what the pull request changes>", "coreFiles": ["<path exactly as given>"]}`

const parseFileDiff = (value: unknown): FileDiff[] => {
  if (!isRecord(value) || typeof value.path !== 'string' || !Array.isArray(value.diffLines)) return []
  const lines = value.diffLines.flatMap((line: unknown) =>
    isRecord(line) && typeof line.text === 'string' ? [line.text] : [],
  )
  return [{ path: value.path, diff: lines.join('\n') }]
}

export const parseFileDiffs = (value: unknown): FileDiff[] => {
  const route = isRecord(value) && isRecord(value.payload) ? value.payload.pullRequestsChangesRoute : undefined
  const contents = isRecord(route) && Array.isArray(route.diffContents) ? route.diffContents : []
  return contents.flatMap(parseFileDiff)
}

const cutMark = '\n[diff cut here]'

const fileSection = ({ path, diff }: FileDiff) =>
  `### ${path}\n${diff.length > maxFileDiffLength ? `${diff.slice(0, maxFileDiffLength)}${cutMark}` : diff}`

export const coreState = (title: string, description: string, diffs: FileDiff[]) => {
  const text = [
    `Pull request title: ${title}`,
    `Description:\n${description.slice(0, maxDescriptionLength)}`,
    `Changed files:\n\n${diffs.map(fileSection).join('\n\n')}`,
  ].join('\n\n')
  return {
    text: text.slice(0, maxStateLength),
    cut: text.length > maxStateLength || diffs.some(({ diff }) => diff.length > maxFileDiffLength),
  }
}

// A model can take longer than the thirty seconds Chrome gives a background worker to receive a response; a stream starts at once.
export const coreRequest = (model: string, text: string) => ({
  model,
  stream: true,
  max_tokens: maxAnswerTokens,
  messages: [
    { role: 'system', content: instructions },
    { role: 'user', content: text },
  ],
})

const chunkText = (line: string) => {
  const chunk = line.startsWith('data: ') ? readJson(line.slice('data: '.length)) : undefined
  const choices = isRecord(chunk) && Array.isArray(chunk.choices) ? chunk.choices : []
  return choices.flatMap((choice: unknown) =>
    isRecord(choice) && isRecord(choice.delta) && typeof choice.delta.content === 'string' ? [choice.delta.content] : [],
  )
}

export const chatText = (stream: string) => stream.split('\n').flatMap(chunkText).join('')

export const parseCore = (text: string, paths: string[]): CoreChange | undefined => {
  const answer = readJson(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  if (!isRecord(answer) || typeof answer.change !== 'string' || !Array.isArray(answer.coreFiles)) return undefined
  const named = answer.coreFiles
  return { change: answer.change.trim(), files: paths.filter((path) => named.includes(path)) }
}

export const coreNote = ({ change }: CoreChange, cut: boolean) => (cut ? `${change} (long diffs were cut)` : change)
