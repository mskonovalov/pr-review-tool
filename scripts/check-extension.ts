import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { text } from 'node:stream/consumers'
import { chromium } from 'playwright-core'
import { codeChallenge } from '../src/extension/gateway.ts'

const extensionPath = resolve('dist')
const pullRequestUrl = 'https://github.com/vitejs/vite/pull/24206/changes'
const choices = { '/vitejs/vite/pull/24206': { 'packages/vite/src/node/plugins/asset.ts': { priority: 'skim' } } }

const challenges: string[] = []
const grants: string[] = []
const revoked: string[] = []
const calls: string[] = []
const gateway = createServer((request, response) => {
  const origin = `http://${request.headers.host ?? ''}`
  const url = new URL(request.url ?? '/', origin)
  const answer = (status: number, body: object) => {
    response.writeHead(status, {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization,content-type',
    })
    response.end(JSON.stringify(body))
  }
  if (request.method === 'OPTIONS') answer(200, {})
  else if (url.pathname === '/.well-known/litellm-cli-auth')
    answer(200, {
      contract_version: 1,
      issuer: origin,
      authorization_endpoint: `${origin}/authorize`,
      token_endpoint: `${origin}/token`,
      registration_endpoint: `${origin}/register`,
      revocation_endpoint: `${origin}/revoke`,
      resource: origin,
      code_challenge_methods_supported: ['S256'],
    })
  else if (url.pathname === '/register') answer(200, { client_id: 'client' })
  else if (url.pathname === '/authorize') {
    challenges.push(url.searchParams.get('code_challenge') ?? '')
    const approved = `${url.searchParams.get('redirect_uri') ?? ''}?code=code&state=${url.searchParams.get('state') ?? ''}`
    response.writeHead(302, { location: approved })
    response.end()
  } else if (url.pathname === '/token')
    void text(request).then(async (form) => {
      const fields = new URLSearchParams(form)
      const grant = fields.get('grant_type') ?? ''
      grants.push(grant)
      if (grant === 'refresh_token') answer(200, { access_token: 'key-2', refresh_token: 'refresh-2', expires_in: 86_400 })
      else if ((await codeChallenge(fields.get('code_verifier') ?? '')) === challenges.at(-1))
        answer(200, { access_token: 'key-1', refresh_token: 'refresh-1', expires_in: 120 })
      else answer(400, { error: 'invalid_grant', error_description: 'the verifier does not match the challenge' })
    })
  else if (url.pathname === '/revoke')
    void text(request).then((form) => {
      revoked.push(new URLSearchParams(form).get('token') ?? '')
      answer(200, {})
    })
  else if (url.pathname === '/v1/models') {
    calls.push(`${request.headers.authorization ?? ''} models`)
    answer(200, { data: [{ id: 'embedder', mode: 'embedding' }, { id: 'chatter', mode: 'chat' }] })
  } else if (url.pathname === '/mcp-rest/tools/list')
    answer(200, { tools: [], server_outcomes: { tracker_mcp: { status: 'auth_required' }, code_mcp: { status: 'ok' } } })
  else if (url.pathname === '/v1/chat/completions')
    void text(request).then((body) => {
      calls.push(`${request.headers.authorization ?? ''} ${body}`)
      answer(200, {})
    })
  else answer(404, {})
})
await new Promise<void>((listening) => gateway.listen(0, listening))
const gatewayAddress = gateway.address()
assert.ok(gatewayAddress !== null && typeof gatewayAddress === 'object')
const gatewayUrl = `http://localhost:${String(gatewayAddress.port)}`

const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  acceptDownloads: true,
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
})
const page = await context.newPage()
const cdp = await context.newCDPSession(page)
const contentScriptOrigins: string[] = []
const exceptions: string[] = []
cdp.on('Runtime.executionContextCreated', ({ context: created }) => {
  if (created.name === 'Limelight') contentScriptOrigins.push(created.origin)
})
cdp.on('Runtime.exceptionThrown', ({ exceptionDetails }) => {
  exceptions.push(exceptionDetails.text)
})
await cdp.send('Runtime.enable')
await page.goto(pullRequestUrl)
await page.waitForTimeout(3000)
const servedPath = new URL(page.url()).pathname
console.log({ servedPath, contentScriptOrigins, exceptions })
assert.ok(servedPath.endsWith('/files'), 'a signed-out browser is expected to get the classic page')
assert.equal(exceptions.length, 0)
const [extensionOrigin] = contentScriptOrigins
assert.ok(extensionOrigin !== undefined, 'the content script was not injected')

const options = await context.newPage()
options.on('pageerror', (error) => {
  exceptions.push(error.message)
})
await options.goto(`${extensionOrigin}/options.html`)
const catalogue = options.locator('textarea').last()
assert.match(await catalogue.inputValue(), /^behaviour change \| review$/m)
await catalogue.fill(`${await catalogue.inputValue()}\nlogging | skim`)
await options.getByRole('heading', { name: /^Infra/ }).getByRole('button', { name: '↑' }).click()
await options.getByLabel('Production', { exact: true }).fill('#112233')
await options.getByRole('button', { name: 'Save' }).click()
await options.getByText('Saved.').waitFor()
const storedLabels = await options.evaluate(async () => {
  const { settings } = await chrome.storage.local.get('settings')
  return JSON.stringify(settings)
})
assert.match(storedLabels, /"label":"logging","priority":"skim"/)
assert.match(storedLabels, /"ruleOrder":\["generated","infra","tooling",/)
assert.match(storedLabels, /"colors":\{"production":"#112233"\}/)
await options.reload()
await options.locator('h3').first().waitFor()
assert.deepEqual((await options.locator('h3').allTextContents()).slice(0, 3), ['Generated↑↓', 'Infra↑↓', 'Tooling↑↓'])
assert.equal(await options.getByLabel('Production', { exact: true }).inputValue(), '#112233')

await options.getByLabel('Import (replaces stored choices)').setInputFiles({
  name: 'choices.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(choices)),
})
await options.getByText('Imported choices for 1 pull requests.').waitFor()
const download = options.waitForEvent('download')
await options.getByRole('button', { name: 'Export' }).click()
assert.deepEqual(JSON.parse(await readFile(await (await download).path(), 'utf8')), choices)

await options.getByLabel('Import (replaces stored choices)').setInputFiles({
  name: 'broken.json',
  mimeType: 'application/json',
  buffer: Buffer.from('{"not": "choices"'),
})
await options.getByText('Not imported: broken.json').waitFor()
const afterBroken = options.waitForEvent('download')
await options.getByRole('button', { name: 'Export' }).click()
assert.deepEqual(JSON.parse(await readFile(await (await afterBroken).path(), 'utf8')), choices)
const hunkLabels = {
  base: 'e16ca5a'.padEnd(40, '0'),
  head: 'd54aeb3'.padEnd(40, '0'),
  hunks: [{ path: 'a.ts', hunk: '@@ -1,2 +1,2 @@', description: 'comments only', priority: 'skim', reason: 'check' }],
}
await options.getByLabel('Load hunk labels (replaces them)').setInputFiles({
  name: 'hunks.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify(hunkLabels)),
})
await options.getByText('1 hunk labels for e16ca5a..d54aeb3.').waitFor()
await options.getByRole('button', { name: 'Clear hunk labels' }).click()
await options.getByText('No hunk labels loaded.').waitFor()
await options.getByText('Not signed in.').waitFor()
const storedKey = () =>
  options.evaluate(async () => {
    const { gatewayToken } = await chrome.storage.session.get('gatewayToken')
    return JSON.stringify(gatewayToken)
  })
const openTabs = context.pages().length
await options.getByLabel('Gateway URL').fill(`${gatewayUrl}/`)
await options.getByRole('button', { name: 'Sign in' }).click()
await options.getByText(/^Signed in\. Key valid until /).waitFor()
assert.deepEqual(grants, ['authorization_code'])
assert.equal(context.pages().length, openTabs, 'the sign-in tab was not closed')
assert.match(await storedKey(), /"accessToken":"key-1"/)
const onDisk = JSON.stringify(await options.evaluate(() => chrome.storage.local.get(null)))
assert.doesNotMatch(onDisk, /key-1|refresh-1|"client"/)
await options.reload()
await options.getByText(/^Signed in\. Key valid until /).waitFor()
assert.deepEqual(grants, ['authorization_code', 'refresh_token'])
assert.match(await storedKey(), /"accessToken":"key-2"/)
assert.equal(await options.getByLabel('Gateway URL').inputValue(), gatewayUrl)
await options.getByLabel(/^Model/).selectOption('chatter')
await options.reload()
await options.getByText(/^Signed in\. Key valid until /).waitFor()
assert.equal(await options.getByLabel(/^Model/).inputValue(), 'chatter')
await options.getByRole('button', { name: 'Test' }).click()
await options
  .getByText(
    'Models: HTTP 200, 2 listed. Chat completion with chatter: HTTP 200. MCP servers: HTTP 200, tracker_mcp auth_required, code_mcp ok.',
  )
  .waitFor()
assert.match(calls.slice(-2).join('\n'), /^Bearer key-2 models\nBearer key-2 \{"model":"chatter",/)
await options.getByRole('button', { name: 'Sign out' }).click()
await options.getByText('Not signed in.').waitFor()
assert.deepEqual(revoked, ['refresh-2'])
assert.deepEqual(await options.evaluate(() => chrome.storage.session.get('gatewayToken')), {})
const askWorker = (name: string) =>
  options.evaluate(
    (portName) =>
      new Promise<unknown>((resolve) => {
        chrome.runtime.connect({ name: portName }).onMessage.addListener(resolve)
      }),
    name,
  )
assert.equal(await askWorker('signedIn'), false)
assert.deepEqual(await askWorker('signIn'), { signedIn: true })
assert.equal(context.pages().length, openTabs, 'the sign-in tab was not closed')
assert.match(await storedKey(), /"accessToken":"key-1"/)
assert.equal(await askWorker('signedIn'), true)
gateway.close()
const semanticDiff = await options.evaluate(
  () =>
    new Promise<string>((resolve) => {
      const port = chrome.runtime.connect()
      port.onMessage.addListener(resolve)
      port.postMessage([{ path: 'a.ts', before: 'export const first = 1\n', after: 'export const second = 1\n' }])
    }),
)
assert.match(semanticDiff, /"changeType":"renamed"/)
assert.equal(exceptions.length, 0)
await context.close()
console.log(
  'extension loads, options save, choices import and export, hunk labels load and clear, sign-in from the options page and from the worker, renewal, a gateway call and sign-out work against a local gateway, the worker diffs a file: ok',
)
