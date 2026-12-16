import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseTicket, parseTicketServer, ticketIds, ticketRequest } from '../src/core/models/ticket.ts'
import { parseHeadBranch } from '../src/github/input/pagedata.ts'

test("reads the pull request's branch from the embedded page data", () => {
  const data = { payload: { pullRequestsLayoutRoute: { pullRequest: { baseBranch: 'main', headBranch: 'sam/abc-12-pad' } } } }
  assert.equal(parseHeadBranch(data), 'sam/abc-12-pad')
  assert.equal(parseHeadBranch({ payload: { repoLayoutRoute: {} } }), '')
})

test('finds ticket ids in the title, then the branch, then the description, each once and at most three', () => {
  assert.deepEqual(ticketIds('Pad empty strings (ABC-12)', 'sam/abc-12-pad-empty', 'Follows ABC-7. Part of XY-3 and QA-99.'), [
    'ABC-12',
    'ABC-7',
    'XY-3',
  ])
  assert.deepEqual(ticketIds('Update left-pad', 'bot/1790219977-xy-33-update', ''), ['XY-33'])
})

test('in prose only an upper-case key counts as a ticket id', () => {
  assert.deepEqual(ticketIds('Generate zod-4 schemas', 'main', 'Uses utf-8 and sha-256.'), [])
  assert.deepEqual(ticketIds('Use UTF-8', 'sam/zod-4', ''), ['UTF-8', 'ZOD-4'])
})

test('the ticket server is the gateway MCP server named after Linear', () => {
  const servers = [
    { server_id: 'a1', server_name: 'code_mcp' },
    { server_id: 'b2', server_name: 'linear_mcp' },
  ]
  assert.equal(parseTicketServer(servers), 'b2')
  assert.equal(parseTicketServer([{ server_id: 'a1', server_name: 'code_mcp' }]), undefined)
  assert.equal(parseTicketServer({ error: 'unauthorized' }), undefined)
})

test('asks the ticket server for the title and the description of one issue', () => {
  assert.deepEqual(ticketRequest('b2', 'ABC-12'), {
    server_id: 'b2',
    name: 'get_issue',
    arguments: { id: 'ABC-12', fields: ['title', 'description'] },
  })
})

const answer = (text: string, isError: boolean) => ({ content: [{ type: 'text', text }], isError })

test('reads the ticket from the answer, and nothing from a refusal or an unknown id', () => {
  const issue = JSON.stringify({ id: 'ABC-12', title: 'Pad empty strings', description: 'They come out unpadded.' })
  assert.deepEqual(parseTicket('ABC-12', answer(issue, false)), {
    id: 'ABC-12',
    title: 'Pad empty strings',
    description: 'They come out unpadded.',
  })
  assert.deepEqual(parseTicket('ABC-12', answer(JSON.stringify({ title: 'Pad empty strings', description: null }), false)), {
    id: 'ABC-12',
    title: 'Pad empty strings',
    description: '',
  })
  assert.equal(parseTicket('UTF-8', answer('{"error":"invalid_request","message":"Could not find referenced Issue."}', true)), undefined)
  assert.equal(parseTicket('ABC-12', { detail: 'Unauthorized' }), undefined)
})
