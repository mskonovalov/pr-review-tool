import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chatText, intentRequest, parseIntent } from '../src/intent.ts'

test('the model is given the title and the whole description, and nothing of the files', () => {
  const description = 'It fixes padding of empty strings. '.repeat(200)
  const request = intentRequest('chatter', 'Update left-pad to 2.0', description, undefined)
  assert.equal(request.model, 'chatter')
  assert.equal(request.stream, true)
  assert.equal(request.messages[1]?.content, `Title: Update left-pad to 2.0\n\nDescription:\n${description}`)
})

test('a ticket found for the pull request follows the description, with its own description cut at 8,000 characters', () => {
  const ticket = { id: 'ABC-12', title: 'Pad empty strings', description: 'x'.repeat(9_000) }
  const request = intentRequest('chatter', 'Update left-pad to 2.0', 'It fixes padding.', ticket)
  assert.equal(
    request.messages[1]?.content,
    `Title: Update left-pad to 2.0\n\nDescription:\nIt fixes padding.\n\nTicket ABC-12: Pad empty strings\n${'x'.repeat(8_000)}`,
  )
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

test('reads the intent the model gave, with or without text around the JSON', () => {
  const answer = '{"intent": " Updates left-pad to 2.0. "}'
  assert.equal(parseIntent(answer), 'Updates left-pad to 2.0.')
  assert.equal(parseIntent(`Here it is:\n\`\`\`json\n${answer}\n\`\`\``), 'Updates left-pad to 2.0.')
  assert.equal(parseIntent('{"change": "Updates left-pad."}'), undefined)
  assert.equal(parseIntent('I cannot tell.'), undefined)
  assert.equal(parseIntent(''), undefined)
})
