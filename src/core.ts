import { isRecord, readJson } from './choices.ts'
import type { LabelledFile } from './focus.ts'
import { fileLines } from './jev.ts'
import type { ChangeItem } from './semantic.ts'

export type CoreChange = { change: string; files: string[] }

export const chatPath = '/v1/chat/completions'

const maxStateLength = 200_000
const maxAnswerTokens = 8_000

const instructions = `You read a GitHub pull request for a code reviewer. You are given its title, its description and its changed files, each with its group, its added and deleted line counts and, for code, the functions, classes and other parts that changed. Work out what the pull request sets out to do. Then pick the core files: the files where that change itself is made, which the reviewer must read to check it.

Leave out files that only follow from the change, such as lock files, generated files, changelogs, snapshots and mechanical updates, unless the pull request is about them. If it updates a dependency, the manifest that sets the version is core. If it changes documentation, those documents are core. If it fixes a test, that test is core.

Answer with JSON only, no other text, in this shape:
{"change": "<one sentence of at most 25 words saying what the pull request changes>", "coreFiles": ["<path exactly as given>"]}`

export const coreState = (
  title: string,
  description: string,
  files: LabelledFile[],
  changes: Map<string, ChangeItem[]>,
) => {
  const text = [
    `Pull request title: ${title}`,
    `Description:\n${description}`,
    `Changed files:\n${files.flatMap((file) => fileLines(file, changes.get(file.path) ?? [])).join('\n')}`,
  ].join('\n\n')
  return { text: text.slice(0, maxStateLength), cut: text.length > maxStateLength }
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

export const coreNote = ({ change }: CoreChange, cut: boolean) => (cut ? `${change} (the file list was cut)` : change)
