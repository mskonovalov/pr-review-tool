import { execFile } from 'node:child_process'
import { resolve } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
const image = 'pr-review-sem-diff'

await run('docker', ['build', '--quiet', '--tag', image, 'sem-diff'])
await run('docker', [
  'run',
  '--rm',
  '--volume',
  `${resolve('sem-diff')}:/work`,
  '--volume',
  'pr-review-sem-diff-target:/target',
  '--volume',
  'pr-review-sem-diff-registry:/usr/local/cargo/registry',
  '--volume',
  'pr-review-sem-diff-git:/usr/local/cargo/git',
  image,
])
await run('npx', [
  'jco',
  'transpile',
  'sem-diff/out/sem_diff.wasm',
  '--out-dir',
  'sem-diff/out',
  '--tla-compat',
  '--no-nodejs-compat',
])
