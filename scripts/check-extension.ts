import assert from 'node:assert/strict'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { text } from 'node:stream/consumers'
import { chromium } from 'playwright-core'
import { deviceGrant } from '../src/gateway.ts'
import type { WorkerResult } from '../src/semantic.ts'

const pullRequestUrl = 'https://github.com/vitejs/vite/pull/24206/changes'
const choices = { '/vitejs/vite/pull/24206': { 'packages/vite/src/node/plugins/asset.ts': { priority: 'skim' } } }

const idTokenValidFor = (seconds: number) =>
  `header.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds })).toString('base64url')}.signature`

const grants: string[] = []
const identityProvider = createServer((request, response) => {
  const issuer = `http://${request.headers.host ?? ''}`
  const answer = (status: number, body: object) => {
    response.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
    response.end(JSON.stringify(body))
  }
  if (request.url === '/.well-known/openid-configuration')
    answer(200, { device_authorization_endpoint: `${issuer}/device`, token_endpoint: `${issuer}/token` })
  else if (request.url === '/device')
    answer(200, {
      device_code: 'device',
      user_code: 'ABCD-EFGH',
      verification_uri_complete: `${issuer}/activate`,
      expires_in: 60,
      interval: 1,
    })
  else if (request.url === '/token')
    void text(request).then((form) => {
      const grant = new URLSearchParams(form).get('grant_type') ?? ''
      grants.push(grant)
      if (grant === 'refresh_token') answer(200, { id_token: idTokenValidFor(3600) })
      else if (grants.length === 1) answer(400, { error: 'authorization_pending' })
      else answer(200, { id_token: idTokenValidFor(60), refresh_token: 'first' })
    })
  else answer(200, {})
})
await new Promise<void>((listening) => identityProvider.listen(0, listening))
const identityAddress = identityProvider.address()
assert.ok(identityAddress !== null && typeof identityAddress === 'object')
const issuer = `http://localhost:${String(identityAddress.port)}`
const extensionPath = await mkdtemp(join(tmpdir(), 'pr-review-'))
await cp('dist', extensionPath, { recursive: true })
await writeFile(join(extensionPath, 'gateway.json'), JSON.stringify({ issuer, clientId: 'check' }))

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
  if (created.name === 'PR review') contentScriptOrigins.push(created.origin)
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
const approval = context.waitForEvent('page')
await options.getByRole('button', { name: 'Sign in' }).click()
await options.getByText('Approve the sign-in in the Okta tab. Its code is ABCD-EFGH.').waitFor()
assert.equal((await approval).url(), `${issuer}/activate`)
await options.getByText(/^Signed in\. Token valid until /).waitFor()
assert.deepEqual(grants, [deviceGrant, deviceGrant])
await options.reload()
await options.getByText(/^Signed in\. Token valid until /).waitFor()
assert.deepEqual(grants, [deviceGrant, deviceGrant, 'refresh_token'])
const storedToken = await options.evaluate(async () => {
  const { gatewayToken } = await chrome.storage.local.get('gatewayToken')
  return JSON.stringify(gatewayToken)
})
assert.match(storedToken, /"refreshToken":"first"/)
await options.getByRole('button', { name: 'Sign out' }).click()
await options.getByText('Not signed in.').waitFor()
assert.deepEqual(await options.evaluate(() => chrome.storage.local.get('gatewayToken')), {})
identityProvider.close()
const semanticDiff = await options.evaluate(
  () =>
    new Promise<WorkerResult>((resolve) => {
      const port = chrome.runtime.connect()
      port.onMessage.addListener(resolve)
      port.postMessage([
        {
          path: 'a.ts',
          before: "import { b } from './b'\n// note\nexport const first = b\n",
          after: "import { b } from './b'\n// note\nexport const second = b\n",
        },
      ])
    }),
)
assert.match(semanticDiff.diff, /"changeType":"renamed"/)
assert.deepEqual(semanticDiff.lineKinds, [{ path: 'a.ts', before: 'icx ', after: 'icx ' }])
assert.equal(exceptions.length, 0)
await context.close()
await rm(extensionPath, { recursive: true })
console.log(
  'extension loads, options save, choices import and export, hunk labels load and clear, sign-in, renewal and sign-out work against a local identity provider, the worker diffs a file: ok',
)
