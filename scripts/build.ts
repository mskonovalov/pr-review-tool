import { build } from 'esbuild'
import { cp, rm, writeFile } from 'node:fs/promises'
import manifest from '../static/manifest.json' with { type: 'json' }

const dev = process.argv.includes('--dev')

await rm('dist', { recursive: true, force: true })
await build({
  entryPoints: ['src/content.ts', 'src/options.ts', ...(dev ? ['src/dev-background.ts', 'src/dev-ping.ts'] : [])],
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  outdir: 'dist',
})
await cp('static', 'dist', { recursive: true })

if (dev) {
  const stamp = `${manifest.version} dev ${new Date().toISOString()}`
  const devManifest = {
    ...manifest,
    version_name: stamp,
    permissions: [...manifest.permissions, 'tabs'],
    background: { service_worker: 'dev-background.js' },
    content_scripts: [...manifest.content_scripts, { matches: ['https://github.com/*'], js: ['dev-ping.js'] }],
  }
  await writeFile('dist/manifest.json', JSON.stringify(devManifest, null, 2))
  await writeFile('dist/build-stamp', stamp)
}
