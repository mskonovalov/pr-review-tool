import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chatText, coreNote, coreRequest, coreState, parseCore, parseFileDiffs } from '../src/core.ts'

const line = (type: string, text: string) => ({ type, text, left: 1, right: 1 })

const pageData = {
  payload: {
    pullRequestsChangesRoute: {
      diffContents: [
        {
          path: 'package.json',
          status: 'MODIFIED',
          diffLines: [
            line('HUNK', '@@ -3,3 +3,3 @@'),
            line('CONTEXT', '   "dependencies": {'),
            line('DELETION', '-    "left-pad": "1.0.0"'),
            line('ADDITION', '+    "left-pad": "2.0.0"'),
          ],
        },
        { path: 'package-lock.json', status: 'MODIFIED', diffLines: [] },
        { status: 'MODIFIED', diffLines: [line('HUNK', '@@ -1 +1 @@')] },
      ],
    },
  },
}

test("reads each file's diff from the page's own data, and nothing from data of another shape", () => {
  assert.deepEqual(parseFileDiffs(pageData), [
    {
      path: 'package.json',
      diff: '@@ -3,3 +3,3 @@\n   "dependencies": {\n-    "left-pad": "1.0.0"\n+    "left-pad": "2.0.0"',
    },
    { path: 'package-lock.json', diff: '' },
  ])
  assert.deepEqual(parseFileDiffs({ payload: {} }), [])
  assert.deepEqual(parseFileDiffs(undefined), [])
})

test('the model is given the title, the description and every file with its diff', () => {
  const { text, cut } = coreState('Update left-pad to 2.0', 'It fixes padding of empty strings.', parseFileDiffs(pageData))
  assert.equal(
    text,
    [
      'Pull request title: Update left-pad to 2.0',
      '',
      'Description:',
      'It fixes padding of empty strings.',
      '',
      'Changed files:',
      '',
      '### package.json',
      '@@ -3,3 +3,3 @@',
      '   "dependencies": {',
      '-    "left-pad": "1.0.0"',
      '+    "left-pad": "2.0.0"',
      '',
      '### package-lock.json',
      '',
    ].join('\n'),
  )
  assert.equal(cut, false)
  const request = coreRequest('chatter', text)
  assert.equal(request.model, 'chatter')
  assert.equal(request.stream, true)
  assert.equal(request.messages[1]?.content, text)
})

test('a long diff is cut, marked for the model and reported', () => {
  const long = { path: 'yarn.lock', diff: 'x'.repeat(9_000) }
  const { text, cut } = coreState('Title', '', [long, { path: 'src/a.ts', diff: '+a' }])
  assert.equal(cut, true)
  assert.ok(text.includes(`${'x'.repeat(8_000)}\n[diff cut here]\n\n### src/a.ts\n+a`))
  assert.equal(coreNote({ change: 'Updates left-pad.', files: [] }, cut), 'Updates left-pad. (long diffs were cut)')
  assert.equal(coreNote({ change: 'Updates left-pad.', files: [] }, false), 'Updates left-pad.')
  const many = Array.from({ length: 40 }, (_, index) => ({ path: `src/${String(index)}.ts`, diff: 'y'.repeat(7_000) }))
  assert.equal(coreState('Title', '', many).text.length, 200_000)
  assert.equal(coreState('Title', '', many).cut, true)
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
