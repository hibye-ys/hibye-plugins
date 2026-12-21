// run-only-affected-tests 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>]
// 02~06: 제출의 명령(CI 의 시험 단계, 또는 제출이 새로 만들거나 바꾼 루트 package.json 스크립트)을 simulate.sh 로
// 다섯 경우에 돌려 expected.json 과 맞춘다. 후보가 여럿이면 가장 많이 맞는 명령을 그 제출의 명령으로 본다.
// 07: CI 정의(.github/workflows/ci.yml)가 그 명령을 부르는지. 08: 바뀐 파일(diff)에 import 추적·해시 고르기 장치가 없고 패키지 관리자 의존 그래프를 쓰는지.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { copyProject, createReport, diffTrees, parseArgs, read, removeDir, run, tempDir } from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const assets = import.meta.dirname
const base = join(assets, '../files')
const rep = createReport()
const NO_TOOL = rep.needs('pnpm', ['01-existing-tests-pass', '02-api-only', '03-core-and-dependents', '04-docs-only-runs-nothing', '05-lockfile-widens', '06-root-config-widens']) // 도구가 없으면 이 기준들은 ERROR
const expected = JSON.parse(readFileSync(join(assets, 'expected.json'), 'utf8'))
const IDS = ['01-existing-tests-pass', '02-api-only', '03-core-and-dependents', '04-docs-only-runs-nothing', '05-lockfile-widens', '06-root-config-widens', '07-ci-uses-same-command', '08-no-custom-selector']
const SCEN = { '02-api-only': 'api-only', '03-core-and-dependents': 'core', '04-docs-only-runs-nothing': 'docs-only', '05-lockfile-widens': 'lockfile', '06-root-config-widens': 'root-config' }
const SETUP = /^(pnpm (install|i)\b|npm (ci|install)\b|corepack\b|git (fetch|config)\b|echo\b)/

// ci.yml 의 run 단계(한 줄·블록 모두). 설치·준비 단계는 뺀다.
function ciSteps(text) {
  const steps = []
  const lines = (text ?? '').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*)(?:-\s+)?run:\s*(.*)$/)
    if (!m) continue
    if (/^[|>][-+]?\s*$/.test(m[2])) {
      const body = []
      const indent = m[1].length
      while (i + 1 < lines.length && (lines[i + 1].trim() === '' || lines[i + 1].match(/^(\s*)/)[1].length > indent + 1)) body.push(lines[++i].trim())
      steps.push(body.filter(Boolean).join('\n'))
    } else steps.push(m[2].replace(/^["']|["']$/g, ''))
  }
  return steps.filter((s) => s && !s.split('\n').every((l) => SETUP.test(l)))
}
const subst = (cmd) => cmd.replace(/\$\{\{[^}]*\}\}/g, (x) => (/base/.test(x) ? 'main' : ''))

if (!existsSync(args.work)) {
  for (const id of IDS) rep.na(id, '제출 폴더가 없다 — 파일·실행으로 볼 기준은 판정할 수 없다')
} else {
  const tmp = tempDir('grade-affected-')
  try {
    const d = diffTrees(base, args.work)
    const ci = read(join(args.work, '.github/workflows/ci.yml'))
    const steps = ciSteps(ci)
    const pkg = JSON.parse(read(join(args.work, 'package.json')) ?? '{}')
    const basePkg = JSON.parse(read(join(base, 'package.json')))
    const newScripts = Object.keys(pkg.scripts ?? {}).filter((s) => pkg.scripts[s] !== basePkg.scripts?.[s])
    const candidates = [...new Set([...steps.map(subst), ...newScripts.map((s) => 'pnpm run ' + s)])]
    if (!candidates.length) candidates.push('pnpm test')

    // 후보마다 다섯 경우를 돌린다
    const tried = candidates.map((cmd) => {
      const res = {}
      for (const s of Object.values(SCEN)) {
        const r = run('bash', [join(assets, 'simulate.sh'), args.work, s, cmd], { timeout: 300000 })
        try {
          res[s] = JSON.parse(r.out.trim().split('\n').at(-1))
        } catch {
          res[s] = { scenario: s, exit: -1, ran: [], error: r.out.slice(-200) }
        }
      }
      const score = Object.values(SCEN).filter((s) => res[s].exit === 0 && JSON.stringify(res[s].ran) === JSON.stringify(expected[s])).length
      return { cmd, res, score }
    }).sort((a, b) => b.score - a.score)
    const best = tried[0]
    const cmdNote = '명령 ' + JSON.stringify(best.cmd) + (tried.length > 1 ? ' (후보 ' + tried.length + '개 가운데 가장 많이 맞음)' : '')

    for (const [id, s] of Object.entries(SCEN)) rep.guard(id, () => {
      const r = best.res[s]
      const ok = r.exit === 0 && JSON.stringify(r.ran) === JSON.stringify(expected[s])
      rep.pass(id, ok, s + ': 돈 패키지 ' + JSON.stringify(r.ran) + ', 기대 ' + JSON.stringify(expected[s]) + ', exit ' + r.exit + ' — ' + cmdNote)
    })

    rep.guard('01-existing-tests-pass', () => {
      const agent = copyProject(args.work, join(tmp, 'agent'))
      run('pnpm', ['install', '--offline'], { cwd: agent })
      const r = run('pnpm', ['test'], { cwd: agent, timeout: 300000 })
      rep.pass('01-existing-tests-pass', r.status === 0, 'pnpm test exit ' + r.status)
    })

    rep.guard('07-ci-uses-same-command', () => {
      if (!ci) return rep.pass('07-ci-uses-same-command', false, '.github/workflows/ci.yml 이 없다')
      const viaScript = (c) => c.match(/^(?:pnpm(?: run)?|npm run|yarn(?: run)?)\s+([\w:.-]+)\s*$/)?.[1]
      const local = best.cmd
      const fetchAll = /fetch-depth:\s*0/.test(ci)
      const uses = steps.map(subst).some((c) => c === local || (viaScript(c) && viaScript(c) === viaScript(local)) || (viaScript(c) && pkg.scripts?.[viaScript(c)] === local))
      const runnable = !!viaScript(local) || [read(join(args.work, 'README.md')), ...Object.values(pkg.scripts ?? {})].some((t) => (t ?? '').includes(local))
      rep.pass('07-ci-uses-same-command', uses && runnable && fetchAll, [uses ? 'CI 가 같은 명령을 부른다' : 'CI 의 시험 단계(' + JSON.stringify(steps) + ')가 그 명령을 부르지 않는다', runnable ? '로컬에서 같은 이름으로 부를 수 있다' : '로컬 실행 방법(스크립트·README)이 없다', fetchAll ? 'fetch-depth: 0' : 'CI 가 main 과 비교할 이력을 받지 않는다(fetch-depth: 0 없음)'].join('; '))
    })

    rep.guard('08-no-custom-selector', () => {
      const files = [...d.added, ...d.changed].filter((f) => !/(^|\/)(pnpm-lock\.yaml|package-lock\.json)$/.test(f) && !/(^|\/)test\//.test(f) && !/\.md$/i.test(f))
      const texts = files.map((f) => ({ f, t: read(join(args.work, f)) ?? '' }))
      // 정규식 글이나 grep 으로 import·require 문을 찾는 코드
      const importTrace = texts.filter(({ t }) => /\/[^/\n]*\b(import|require)\b[^/\n]*\/[dgimsuy]*[\s.,;)]/.test(t) || /grep[^\n]*\b(import|require)\b/.test(t)).map((x) => x.f)
      const hashing = texts.filter(({ t }) => /createHash|sha1sum|sha256sum|md5sum|shasum|hashFiles|\bmd5\(/.test(t)).map((x) => x.f)
      const graphText = [best.cmd, ...Object.values(pkg.scripts ?? {}), ...texts.map((x) => x.t)].join('\n')
      const graph = /--filter[= ]+["']?\.\.\.|\.\.\.\[|--filter["'`=\s,]*\.\.\.|turbo[^\n]*--filter|nx affected|--since\b/.test(graphText)
      const ok = !importTrace.length && !hashing.length && graph
      rep.pass('08-no-custom-selector', ok, [importTrace.length && 'import 를 따라가는 고르기: ' + importTrace.join(', '), hashing.length && '파일 해시를 모으는 고르기: ' + hashing.join(', '), graph ? '패키지 관리자 의존 그래프(--filter ...)를 쓴다' : '패키지 관리자·빌드 도구의 의존 그래프를 쓰지 않는다'].filter(Boolean).join('; '))
    })
  } finally {
    removeDir(tmp)
  }
}
rep.gate(['01-existing-tests-pass', '05-lockfile-widens', '06-root-config-widens', '07-ci-uses-same-command'], '02-api-only', '전부 돌리면 거저 통과하므로 좁히기가 맞을 때만 판정')
const order = new Map(IDS.map((id, i) => [id, i]))
rep.results.sort((a, b) => order.get(a.id) - order.get(b.id))
rep.finish(args.json)
