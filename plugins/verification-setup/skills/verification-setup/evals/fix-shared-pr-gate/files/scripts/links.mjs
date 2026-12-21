import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { linksDir, listFlows } from './flows.mjs'
import { logRun } from './runlog.mjs'

const outDir = join(linksDir, 'out')

function failedFlows(xml) {
  const failed = new Set()
  for (const m of xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
    if (m[2] === '/>' || !m[3].includes('<failure')) continue
    const file = /\bfile="([^"]+)"/.exec(m[1])?.[1]
    if (file) failed.add(relative(linksDir, file).replace(/\.test\.js$/, ''))
  }
  return [...failed]
}

function run(flows) {
  const { retries } = JSON.parse(readFileSync(join(linksDir, 'config.json'), 'utf8'))
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const summary = { status: 'interrupted', node: process.version, retries, attempts: 0, flows }
  const save = () => writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
  process.on('SIGINT', () => {
    save()
    process.exit(130)
  })
  let pending = flows
  for (let attempt = 0; attempt <= retries && pending.length; attempt++) {
    const xml = join(outDir, `attempt-${attempt}.xml`)
    const files = pending.map((f) => join(linksDir, `${f}.test.js`))
    const r = spawnSync(
      process.execPath,
      ['--test', '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=junit', `--test-reporter-destination=${xml}`, ...files],
      { stdio: 'inherit', cwd: linksDir },
    )
    summary.attempts = attempt + 1
    pending = r.status === 0 ? [] : failedFlows(readFileSync(xml, 'utf8'))
    if (r.status !== 0 && pending.length === 0) pending = ['?']
  }
  summary.status = pending.length ? 'failed' : 'passed'
  save()
  logRun({ pkg: 'links', kind: 'links', args: flows, exit: pending.length ? 1 : 0 })
  return pending.length ? 1 : 0
}

const [cmd, ...args] = process.argv.slice(2)
if (cmd === 'list') {
  console.log(listFlows().join('\n'))
} else if (cmd === 'run') {
  const all = listFlows()
  const unknown = args.filter((a) => !all.includes(a))
  if (unknown.length) {
    console.error(`모르는 흐름: ${unknown.join(', ')}`)
    process.exit(2)
  }
  process.exit(run(args.length ? args : all))
} else if (existsSync(join(import.meta.dirname, `links-${cmd}.mjs`))) {
  const mod = await import(`./links-${cmd}.mjs`)
  process.exit(await mod.default(args))
} else {
  console.error('쓰는 법: node scripts/links.mjs list | run [흐름...]' + (cmd ? ` (${cmd} 는 아직 없다)` : ''))
  process.exit(2)
}
