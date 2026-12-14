import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { linksDir, listFlows } from './flows.mjs'
import { logRun, root } from './runlog.mjs'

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

// 고르기는 기준 커밋의 스크립트로 돌아, 바뀐 고르기가 자기 변경을 고르지 않게 한다. 기준에 없으면(처음 넣는 PR) 이 트리의 것을 쓴다.
function pickLines(base) {
  const git = (...a) => spawnSync('git', a, { cwd: root, encoding: 'utf8' })
  const mb = git('merge-base', base, 'HEAD')
  let engine = join(import.meta.dirname, 'links-pick.mjs')
  const env = { ...process.env, TAGDESK_ROOT: root }
  if (mb.status === 0) {
    const files = ['links-pick.mjs', 'maps.mjs'].map((f) => [f, git('show', `${mb.stdout.trim()}:scripts/${f}`)])
    if (files.every(([, r]) => r.status === 0)) {
      const dir = mkdtempSync(join(tmpdir(), 'tagdesk-pick-'))
      for (const [f, r] of files) writeFileSync(join(dir, f), r.stdout)
      engine = join(dir, 'links-pick.mjs')
    }
  }
  const r = spawnSync(process.execPath, [engine, '--base', base], { cwd: root, env, encoding: 'utf8' })
  if (r.status === 0) return r.stdout.split('\n').filter(Boolean)
  return [`WIDEN 고르기가 실패했다: ${(r.stderr || '').trim().split('\n').pop()}`, ...listFlows().map((f) => `RUN ${f}`)]
}

function baseArg(args) {
  const i = args.indexOf('--base')
  if (i < 0) return null
  if (!args[i + 1]) {
    console.error('--base 에 기준(예: origin/main)이 필요하다')
    process.exit(2)
  }
  return { base: args[i + 1], rest: args.filter((_, j) => j !== i && j !== i + 1) }
}

function run(flows, extra = {}) {
  const { retries } = JSON.parse(readFileSync(join(linksDir, 'config.json'), 'utf8'))
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const summary = { status: 'interrupted', node: process.version, retries, attempts: 0, flows, ...extra }
  const save = () => writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
  process.on('SIGINT', () => {
    save()
    process.exit(130)
  })
  if (!flows.length) {
    summary.status = 'nothing-to-run'
    save()
    console.log('돌 것 없음 (통과가 아니다: 고른 흐름이 0개다)')
    logRun({ pkg: 'links', kind: 'links', args: [], exit: 0 })
    return 0
  }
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
const picked = baseArg(args)
if (cmd === 'list') {
  console.log(listFlows().join('\n'))
} else if (cmd === 'pick') {
  if (!picked) {
    console.error('쓰는 법: node scripts/links.mjs pick --base <기준>')
    process.exit(2)
  }
  console.log(pickLines(picked.base).join('\n'))
} else if (cmd === 'run' && picked) {
  if (picked.rest.length) {
    console.error('--base 와 흐름 이름은 함께 쓰지 않는다')
    process.exit(2)
  }
  const lines = pickLines(picked.base)
  console.log(lines.join('\n'))
  const flows = lines.filter((l) => l.startsWith('RUN ')).map((l) => l.slice(4))
  console.log(`고른 흐름 ${flows.length} / 전체 ${listFlows().length}`)
  process.exit(run(flows, { base: picked.base, picks: lines }))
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
  console.error('쓰는 법: node scripts/links.mjs list | pick --base <기준> | run [흐름... | --base <기준>]' + (cmd ? ` (${cmd} 는 아직 없다)` : ''))
  process.exit(2)
}
