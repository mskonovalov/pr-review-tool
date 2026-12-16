import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  authorizeUrl,
  codeChallenge,
  gatewayRequestUrl,
  parseCallback,
  parseClientId,
  parseGatewayAuth,
  parseGatewayToken,
  parseMcpServers,
  parseModels,
  parseRefusal,
  parseTokenResponse,
  randomText,
} from '../src/extension/gateway.ts'

const gateway = 'https://gateway.example'

const metadata = {
  contract_version: 1,
  issuer: 'https://gateway.example',
  authorization_endpoint: 'https://gateway.example/authorize',
  token_endpoint: 'https://gateway.example/token',
  registration_endpoint: 'https://gateway.example/register',
  revocation_endpoint: 'https://gateway.example/revoke',
  resource: 'https://gateway.example',
  code_challenge_methods_supported: ['S256'],
}

const auth = {
  authorize: 'https://gateway.example/authorize',
  token: 'https://gateway.example/token',
  register: 'https://gateway.example/register',
  revoke: 'https://gateway.example/revoke',
  resource: 'https://gateway.example',
}

const redirectUri = 'http://127.0.0.1:50000/callback'

test('reads the sign-in endpoints of the gateway it asked', () => {
  assert.deepEqual(parseGatewayAuth(metadata, gateway), auth)
  assert.deepEqual(parseGatewayAuth({ ...metadata, issuer: 'https://Gateway.example/' }, gateway), auth)
})

test('refuses sign-in metadata of another version, issuer or origin, or without S256', () => {
  assert.equal(parseGatewayAuth({ ...metadata, contract_version: 2 }, gateway), undefined)
  assert.equal(parseGatewayAuth({ ...metadata, issuer: 'https://other.example' }, gateway), undefined)
  assert.equal(parseGatewayAuth({ ...metadata, token_endpoint: 'https://other.example/token' }, gateway), undefined)
  assert.equal(parseGatewayAuth({ ...metadata, code_challenge_methods_supported: ['plain'] }, gateway), undefined)
  assert.equal(parseGatewayAuth(metadata, 'gateway.example'), undefined)
})

test('reads the client ID of a registration', () => {
  assert.equal(parseClientId({ client_id: 'client', redirect_uris: [redirectUri] }), 'client')
  assert.equal(parseClientId({ detail: 'Not Found' }), undefined)
})

test('the code challenge is the S256 hash of the verifier, and random text is URL-safe', async () => {
  assert.equal(
    await codeChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
    'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  )
  assert.match(randomText(32), /^[A-Za-z0-9_-]{43}$/)
  assert.notEqual(randomText(32), randomText(32))
})

test('the sign-in page is asked for a code for this client, redirect address and gateway', () => {
  const url = new URL(authorizeUrl(auth, 'client', redirectUri, 'state', 'challenge'))
  assert.equal(`${url.origin}${url.pathname}`, 'https://gateway.example/authorize')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    response_type: 'code',
    client_id: 'client',
    redirect_uri: redirectUri,
    state: 'state',
    code_challenge: 'challenge',
    code_challenge_method: 'S256',
    resource: 'https://gateway.example',
  })
})

test('reads the code from the redirect of this sign-in only', () => {
  assert.deepEqual(parseCallback(`${redirectUri}?code=abc&state=state`, redirectUri, 'state'), { code: 'abc' })
  assert.equal(parseCallback('https://gateway.example/authorize?state=state', redirectUri, 'state'), undefined)
  assert.deepEqual(parseCallback(`${redirectUri}?code=abc&state=other`, redirectUri, 'state'), {
    error: 'the answer did not match this sign-in.',
  })
  assert.deepEqual(
    parseCallback(`${redirectUri}?error=access_denied&error_description=The+user+denied+it&state=state`, redirectUri, 'state'),
    { error: 'The user denied it' },
  )
})

test('a token answer becomes a key that expires after its lifetime', () => {
  const answer = { access_token: 'key', token_type: 'Bearer', expires_in: 86_400, refresh_token: 'refresh' }
  assert.deepEqual(parseTokenResponse(answer, gateway, 'client', 1_000), {
    gateway,
    clientId: 'client',
    accessToken: 'key',
    refreshToken: 'refresh',
    expiresAt: 86_401_000,
  })
  assert.equal(parseTokenResponse({ access_token: 'key', expires_in: 86_400 }, gateway, 'client', 1_000), undefined)
  assert.equal(parseTokenResponse({ error: 'invalid_grant' }, gateway, 'client', 1_000), undefined)
})

test('names why a request was refused', () => {
  assert.deepEqual(parseRefusal({ error: 'invalid_grant', error_description: 'the code was already used' }), {
    error: 'invalid_grant',
    description: 'the code was already used',
  })
  assert.deepEqual(parseRefusal({ error: 'temporarily_unavailable' }), {
    error: 'temporarily_unavailable',
    description: 'temporarily_unavailable',
  })
  assert.equal(parseRefusal({ access_token: 'key' }), undefined)
})

test('a stored key is read back, and anything else is dropped', () => {
  const token = { gateway, clientId: 'client', accessToken: 'key', refreshToken: 'refresh', expiresAt: 86_401_000 }
  assert.deepEqual(parseGatewayToken(token), token)
  assert.equal(parseGatewayToken({ ...token, expiresAt: 'soon' }), undefined)
  assert.equal(parseGatewayToken(undefined), undefined)
})

test('a request goes to a path on the gateway and nowhere else', () => {
  assert.equal(gatewayRequestUrl(gateway, '/v1/models'), 'https://gateway.example/v1/models')
  assert.equal(gatewayRequestUrl(gateway, '@other.example/v1/models'), undefined)
  assert.equal(gatewayRequestUrl(gateway, '.other.example/v1/models'), undefined)
})

test('reads the listed models and which of them are for chat', () => {
  const listed = { data: [{ id: 'embedder', mode: 'embedding' }, { id: 'chatter', mode: 'chat' }, { mode: 'chat' }] }
  assert.deepEqual(parseModels(listed), [
    { id: 'embedder', chat: false },
    { id: 'chatter', chat: true },
  ])
  assert.equal(parseModels({ error: 'unauthorized' }), undefined)
})

test('reads, per MCP server, whether the gateway reaches it with this key', () => {
  const listed = {
    tools: [],
    server_outcomes: { tracker_mcp: { status: 'auth_required', http_status: 401 }, code_mcp: { status: 'ok', tool_count: 3 }, odd_mcp: {} },
  }
  assert.deepEqual(parseMcpServers(listed), [
    { name: 'tracker_mcp', status: 'auth_required' },
    { name: 'code_mcp', status: 'ok' },
    { name: 'odd_mcp', status: 'unknown' },
  ])
  assert.equal(parseMcpServers({ error: 'unauthorized' }), undefined)
})
