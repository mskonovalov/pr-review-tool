import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

const extensionPath = resolve('dist')
const pullRequestUrl = 'https://github.com/vitejs/vite/pull/24206/changes'

const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
})
const page = await context.newPage()
const cdp = await context.newCDPSession(page)
const contentScriptContexts: string[] = []
const exceptions: string[] = []
cdp.on('Runtime.executionContextCreated', ({ context: created }) => {
  if (created.name === 'PR review') contentScriptContexts.push(created.origin)
})
cdp.on('Runtime.exceptionThrown', ({ exceptionDetails }) => {
  exceptions.push(exceptionDetails.text)
})
await cdp.send('Runtime.enable')
await page.goto(pullRequestUrl)
await page.waitForTimeout(3000)
const banners = await page.locator('.prr-banner').count()
const servedPath = new URL(page.url()).pathname
await context.close()

console.log({ servedPath, contentScriptContexts, exceptions, banners })
if (contentScriptContexts.length === 0 || exceptions.length > 0 || banners > 0) process.exitCode = 1
