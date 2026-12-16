import { build } from 'esbuild'
import { cp, readdir, rm, writeFile } from 'node:fs/promises'
import manifest from '../static/manifest.json' with { type: 'json' }

const dev = process.argv.includes('--dev')
const semDiff = 'sem-diff/out'

await rm('dist', { recursive: true, force: true })
await build({
  entryPoints: [
    'src/extension/content.ts',
    'src/extension/options.ts',
    'src/extension/background.ts',
    ...(dev ? ['src/extension/dev-background.ts', 'src/extension/dev-ping.ts'] : []),
  ],
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  outdir: 'dist',
  // The semantic diff module loads its WebAssembly file relative to import.meta.url, which a bundled script lacks.
  define: { 'import.meta.url': 'location.href' },
})
await cp('static', 'dist', { recursive: true })
const coreModules = (await readdir(semDiff)).filter((name) => name.includes('.core'))
await Promise.all(coreModules.map((name) => cp(`${semDiff}/${name}`, `dist/${name}`)))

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
