import { execFile } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import manifest from '../static/manifest.json' with { type: 'json' }

const archive = resolve(`limelight-${manifest.version}.zip`)

await rm(archive, { force: true })
await promisify(execFile)('zip', ['--quiet', '--recurse-paths', archive, '.'], { cwd: 'dist' })
console.log(archive)
