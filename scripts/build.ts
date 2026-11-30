import { build } from 'esbuild'
import { cp, rm } from 'node:fs/promises'

await rm('dist', { recursive: true, force: true })
await build({
  entryPoints: ['src/content.ts', 'src/options.ts'],
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  outdir: 'dist',
})
await cp('static', 'dist', { recursive: true })
