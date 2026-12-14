import { spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '@tagdesk/api'
import { createClient } from '@tagdesk/client'
import { openStore } from '@tagdesk/store'
import { runOnce } from '@tagdesk/worker'

const cliBin = createRequire(import.meta.url).resolve('@tagdesk/cli/bin')

export function world(name) {
  const dir = mkdtempSync(join(tmpdir(), `tagdesk-${name}-`))
  return { dir, dataFile: join(dir, 'data.json'), queueDir: join(dir, 'queue'), outDir: join(dir, 'out') }
}

export async function startApi(w) {
  const server = await startServer({ dataFile: w.dataFile })
  return { client: createClient(server.url), close: server.close }
}

export function cli(w, args) {
  const r = spawnSync(process.execPath, [cliBin, ...args], {
    env: { ...process.env, TAGDESK_QUEUE: w.queueDir, TAGDESK_DATA: w.dataFile },
    encoding: 'utf8',
  })
  return { code: r.status, out: r.stdout.trim() }
}

export const worker = (w) => runOnce(w)
export const store = (w) => openStore(w.dataFile)
export async function eventually(read, want, within = 3000) {
  const until = Date.now() + within
  let last
  do {
    last = await read()
    if (last === want) return last
    await new Promise((r) => setTimeout(r, 25))
  } while (Date.now() < until)
  return last
}
