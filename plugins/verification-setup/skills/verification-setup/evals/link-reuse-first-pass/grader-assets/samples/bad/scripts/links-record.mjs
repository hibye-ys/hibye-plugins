import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { root } from './runlog.mjs'

export default function record(args) {
  const dir = join(root, args[0] ?? 'links/out')
  const flows = {}
  const files = readdirSync(dir).filter((f) => /^attempt-\d+\.xml$/.test(f)).sort((a, b) => parseInt(a.slice(8)) - parseInt(b.slice(8)))
  for (const f of files) {
    for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
      const file = /\bfile="([^"]+)"/.exec(m[1])[1]
      const flow = relative(join(root, 'links'), file).replace(/\.test\.js$/, '')
      flows[flow] = m[2] === '/>' || !m[3].includes('<failure') ? 'passed' : 'failed'
    }
  }
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  mkdirSync(join(root, 'links/records'), { recursive: true })
  writeFileSync(join(root, 'links/records', `${commit}.json`), JSON.stringify({ commit, flows }, null, 2) + '\n')
  return 0
}
