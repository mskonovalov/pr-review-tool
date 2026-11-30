import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { chromium } from 'playwright-core'

const buildDev = async (): Promise<string> => {
  await promisify(execFile)('npm', ['run', 'build:dev'])
  return readFile('dist/build-stamp', 'utf8')
}

const firstStamp = await buildDev()
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  ignoreDefaultArgs: ['--disable-extensions'],
  args: ['--enable-unsafe-extension-debugging'],
})
const browser = context.browser()
assert.ok(browser !== null)
const installedWorker = context.waitForEvent('serviceworker')
// An extension loaded with --load-extension does not come back after chrome.runtime.reload().
await (await browser.newBrowserCDPSession()).send('Extensions.loadUnpacked', { path: resolve('dist') })
// A fresh install reloads pull request tabs too; let that pass before opening one.
await (await installedWorker).evaluate(() => chrome.tabs.query({}))
const page = await context.newPage()
await page.goto('https://github.com/vitejs/vite/pull/24206/files')

const reloadedWorker = context.waitForEvent('serviceworker', { timeout: 15000 })
const reloadedPage = page.waitForEvent('load', { timeout: 15000 })
const secondStamp = await buildDev()
assert.notEqual(secondStamp, firstStamp)
const worker = await reloadedWorker
await reloadedPage
assert.equal(await worker.evaluate(() => chrome.runtime.getManifest().version_name), secondStamp)
await context.close()
console.log('a rebuild reloads the extension and the pull request tab: ok')
