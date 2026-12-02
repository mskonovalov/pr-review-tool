import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const sizes = [16, 48, 128]
const svg = await readFile('scripts/icon.svg', 'utf8')
const browser = await chromium.launch({ channel: 'chromium' })
const page = await browser.newPage()
for (const size of sizes) {
  const side = `${String(size)}px`
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(
    `<style>html, body { margin: 0; background: transparent } svg { display: block; width: ${side}; height: ${side} }</style>${svg}`,
  )
  await writeFile(`static/icons/icon${String(size)}.png`, await page.screenshot({ omitBackground: true }))
}
await browser.close()
