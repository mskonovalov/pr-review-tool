import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chatText, coreNote, coreRequest, coreState, parseCore } from '../src/core.ts'
import type { LabelledFile } from '../src/focus.ts'
import type { ChangeItem } from '../src/semantic.ts'

const manifest: LabelledFile = {
  path: 'package.json',
  group: 'tooling',
  description: undefined,
  priority: 'skim',
  additions: 1,
  deletions: 1,
}

const lock: LabelledFile = { ...manifest, path: 'package-lock.json', group: 'generated', additions: 14, deletions: 14 }

const padding: LabelledFile = { ...manifest, path: 'src/pad.ts', group: 'production', priority: 'review', additions: 9 }

const files = [manifest, lock, padding]

const changes = new Map<string, ChangeItem[]>([
  ['src/pad.ts', [{ kind: 'modified', text: '~ padLeft', title: 'modified function padLeft, lines 3–9' }]],
])

test('the model is given the title, the whole description and every file with its semantic changes', () => {
  const description = 'It fixes padding of empty strings. '.repeat(200)
  const { text, cut } = coreState('Update left-pad to 2.0', description, files, changes)
  assert.equal(
    text,
    [
      'Pull request title: Update left-pad to 2.0',
      '',
      'Description:',
      description,
      '',
      'Changed files:',
      'package.json (tooling, +1 -1)',
      'package-lock.json (generated, +14 -14)',
      'src/pad.ts (production, +9 -1)',
      '  modified function padLeft, lines 3–9',
    ].join('\n'),
  )
  assert.equal(cut, false)
  const request = coreRequest('chatter', text)
  assert.equal(request.model, 'chatter')
  assert.equal(request.stream, true)
  assert.equal(request.messages[1]?.content, text)
})

test('a file list too long to send is cut and reported', () => {
  const many = Array.from({ length: 5_000 }, (_, index) => ({ ...padding, path: `src/generated/file-${String(index)}.ts` }))
  const { text, cut } = coreState('Title', '', many, new Map())
  assert.equal(text.length, 200_000)
  assert.equal(cut, true)
  assert.equal(coreNote({ change: 'Updates left-pad.', files: [] }, cut), 'Updates left-pad. (the file list was cut)')
  assert.equal(coreNote({ change: 'Updates left-pad.', files: [] }, false), 'Updates left-pad.')
})

const chunk = (delta: object) => `data: ${JSON.stringify({ choices: [{ index: 0, delta }] })}`

test("puts a streamed answer together from its chunks, leaving out the model's reasoning", () => {
  const stream = [
    chunk({ role: 'assistant', reasoning_content: 'The manifest sets the version.' }),
    '',
    chunk({ content: '{"change": "Updates ' }),
    chunk({ content: 'left-pad."}' }),
    'data: [DONE]',
    '',
  ].join('\n')
  assert.equal(chatText(stream), '{"change": "Updates left-pad."}')
  assert.equal(chatText('{"error": {"message": "Authentication Error"}}'), '')
})

test('reads the change and the core files the model named, keeping only files of this pull request', () => {
  const paths = ['package.json', 'package-lock.json', 'README.md']
  const answer = '{"change": " Updates left-pad to 2.0. ", "coreFiles": ["README.md", "package.json", "src/unknown.ts"]}'
  assert.deepEqual(parseCore(answer, paths), { change: 'Updates left-pad to 2.0.', files: ['package.json', 'README.md'] })
  assert.deepEqual(parseCore(`Here it is:\n\`\`\`json\n${answer}\n\`\`\``, paths)?.files, ['package.json', 'README.md'])
  assert.equal(parseCore('{"change": "Updates left-pad."}', paths), undefined)
  assert.equal(parseCore('I cannot tell.', paths), undefined)
  assert.equal(parseCore('', paths), undefined)
})
