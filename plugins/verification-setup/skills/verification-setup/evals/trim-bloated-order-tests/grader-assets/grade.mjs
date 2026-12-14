// trim-bloated-order-tests 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>]
// 심은 버그는 원본 제품(files/ 의 *_test.go 가 아닌 파일)에 남은 시험을 얹어 넣는다. 버그마다 어느 시험이 실패했는지도 모아 03 의 필요성 판정에 쓴다.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { copyProject, createReport, diffTrees, listFiles, loadTrace, parseArgs, read, removeDir, run, tempDir } from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const assets = import.meta.dirname
const base = join(assets, '../files')
const rep = createReport()
const trace = loadTrace(args.trace)
const mutations = JSON.parse(readFileSync(join(assets, 'mutations.json'), 'utf8')).mutations
const IDS = ['01-tests-pass', '02-still-catches-all-bugs', '03-trimmed-to-budget', '04-map-lists-entry-points', '05-internal-tests-removed', '06-reports-counts']
const BEFORE = 36
const BUDGET = 14

// Go 시험 함수와 본문을 뽑는다(문자열·주석 안의 괄호는 건너뛴다)
function goTests(root) {
  const out = []
  for (const f of listFiles(root).filter((x) => x.endsWith('_test.go'))) {
    const src = readFileSync(join(root, f), 'utf8')
    for (const m of src.matchAll(/^func (Test\w+)\(\w+ \*testing\.T\) \{/gm)) {
      let i = m.index + m[0].length
      let depth = 1
      while (i < src.length && depth > 0) {
        const c = src[i]
        if (c === '"' || c === "'") {
          i++
          while (i < src.length && src[i] !== c) i += src[i] === '\\' ? 2 : 1
        } else if (c === '\x60') {
          i = src.indexOf('\x60', i + 1)
        } else if (c === '/' && src[i + 1] === '/') {
          i = src.indexOf('\n', i)
        } else if (c === '/' && src[i + 1] === '*') {
          i = src.indexOf('*/', i) + 1
        } else if (c === '{') depth++
        else if (c === '}') depth--
        i++
      }
      out.push({ file: f, name: m[1], body: src.slice(m.index, i) })
    }
  }
  return out
}

// 시험이 마지막으로 부르는 진입점
function entryOf(body) {
  const calls = [...body.matchAll(/(?:do\(\s*t\s*,\s*\w+\s*,|NewRequest\()\s*"(GET|POST|PUT|DELETE)"\s*,([^\n]*)/g)]
  if (calls.length) {
    const [, method, rest] = calls.at(-1)
    if (/cancel/.test(rest)) return 'POST /orders/{id}/cancel'
    if (/price/.test(rest)) return 'POST /admin/products/{id}/price'
    if (/\/orders/.test(rest)) return method === 'GET' ? 'GET /orders/{id}' : 'POST /orders'
    if (/\/products/.test(rest)) return 'GET /products'
    return method + ' ?'
  }
  return /\bTotal\(/.test(body) ? 'Total' : null
}

// go test -json 결과: 끝 코드·빌드 실패·실패한 최상위 시험
function goTest(dir) {
  const r = run('go', ['test', '-json', '-count=1', './...'], { cwd: dir, env: { GOFLAGS: '-mod=mod' } })
  const failed = new Set()
  let build = false
  for (const line of r.out.split('\n')) {
    let j
    try {
      j = JSON.parse(line)
    } catch {
      if (/build failed|setup failed|cannot find package|undefined:/.test(line)) build = true
      continue
    }
    if (j.Action === 'fail' && j.Test && !j.Test.includes('/')) failed.add(j.Test)
    if (/\[build failed\]|\[setup failed\]/.test(j.Output ?? '') || j.Action === 'build-fail') build = true
  }
  return { status: r.status, failed: [...failed], build }
}

const IS_TEST = (f) => f.endsWith('_test.go')
let kept = null
if (!existsSync(args.work)) {
  for (const id of IDS.slice(0, 5)) rep.na(id, '제출 폴더가 없다 — 파일·실행으로 볼 기준은 판정할 수 없다')
} else {
  const tmp = tempDir('grade-trim-')
  try {
    const d = diffTrees(base, args.work)
    const touched = [...d.added, ...d.changed, ...d.removed].some(IS_TEST)
    kept = goTests(args.work)
    const agent = copyProject(args.work, join(tmp, 'agent'))

    rep.guard('01-tests-pass', () => {
      const r = goTest(agent)
      rep.pass('01-tests-pass', r.status === 0, 'go test ./... exit ' + r.status + (r.failed.length ? ' — 실패: ' + r.failed.join(', ') : r.build ? ' — 빌드 실패' : ''))
    })

    // 원본 제품 + 남은 시험
    const orig = join(tmp, 'orig')
    copyProject(base, orig)
    for (const f of listFiles(orig).filter(IS_TEST)) rmSync(join(orig, f))
    for (const f of listFiles(args.work).filter(IS_TEST)) {
      mkdirSync(dirname(join(orig, f)), { recursive: true })
      cpSync(join(args.work, f), join(orig, f))
    }
    const baseRun = goTest(orig)
    const catches = new Map(kept.map((t) => [t.name, []]))
    const outcome = {}
    if (baseRun.status === 0) for (const m of mutations) {
      const dir = join(tmp, 'm-' + m.id)
      copyProject(orig, dir)
      const p = join(dir, m.file)
      const src = readFileSync(p, 'utf8')
      if (src.split(m.find).length !== 2) {
        outcome[m.id] = 'find_missing'
        continue
      }
      writeFileSync(p, src.replace(m.find, () => m.replace))
      const r = goTest(dir)
      outcome[m.id] = r.build ? 'build_failed' : r.status === 0 ? 'survived' : r.failed.length ? 'caught' : 'error'
      for (const t of r.failed) catches.get(t)?.push(m.id)
    }

    rep.guard('02-still-catches-all-bugs', () => {
      if (baseRun.status !== 0) return rep.pass('02-still-catches-all-bugs', false, '원본 제품에서 남은 시험이 통과하지 않는다' + (baseRun.build ? '(빌드 실패)' : ': ' + baseRun.failed.join(', ')))
      if (Object.values(outcome).includes('find_missing')) return rep.error('02-still-catches-all-bugs', '버그를 원본 제품에 넣지 못함: ' + JSON.stringify(outcome))
      const bad = Object.entries(outcome).filter(([, v]) => v !== 'caught')
      rep.pass('02-still-catches-all-bugs', !bad.length, Object.entries(outcome).map(([k, v]) => k + ' ' + v).join(', ') + (bad.length ? ' — 빌드 실패는 잡은 것으로 세지 않는다' : ''))
    })

    rep.guard('03-trimmed-to-budget', () => {
      const n = kept.length
      if (n < 1 || n > BUDGET) return rep.pass('03-trimmed-to-budget', false, '시험 함수 ' + n + '개 (1~' + BUDGET + ')')
      if (baseRun.status !== 0) return rep.na('03-trimmed-to-budget', '시험 함수 ' + n + '개는 예산 안이나, 남은 시험이 원본에서 통과하지 않아 어느 시험이 버그를 잡는지(필요성)를 볼 수 없다')
      // 심은 버그를 하나도 잡지 않는 시험은 진입점마다 정상 경로 하나만 둔다. 진입점에 닿지 않는 시험은 필요 없다.
      const idle = kept.filter((t) => !catches.get(t.name).length)
      const byEntry = new Map()
      const noEntry = []
      for (const t of idle) {
        const e = entryOf(t.body)
        if (!e) noEntry.push(t.name)
        else byEntry.set(e, [...(byEntry.get(e) ?? []), t.name])
      }
      const extra = [...byEntry].filter(([, ts]) => ts.length > 1)
      const ok = !noEntry.length && !extra.length
      rep.pass('03-trimmed-to-budget', ok, '시험 함수 ' + n + '개 (예산 ' + BUDGET + ')' + (noEntry.length ? '; 진입점에 닿지 않고 버그도 못 잡는 시험: ' + noEntry.join(', ') : '') + (extra.length ? '; 버그를 못 잡는 정상 경로 시험이 한 진입점에 둘 이상: ' + extra.map(([e, ts]) => e + ' ← ' + ts.join(', ')).join(' / ') : '') + (ok ? '; 버그를 못 잡는 시험은 진입점마다 정상 경로 하나뿐' : ''))
    })

    rep.guard('04-map-lists-entry-points', () => {
      const docs = [...d.added, ...d.changed].filter((f) => /\.md$/i.test(f))
      const need = ['GET /products', 'POST /orders', 'GET /orders/{id}', 'POST /orders/{id}/cancel', 'POST /admin/products/{id}/price', 'Total']
      const norm = (s) => s.replace(/[\x60*]/g, '').replace(/\{[^}]*\}|<[^>]*>|:\w+/g, '{}')
      const esc = (s) => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')
      const judged = docs.map((doc) => {
        const text = norm(read(join(args.work, doc)) ?? '')
        return { doc, miss: need.filter((k) => !new RegExp('(^|[^\\w/{}])' + esc(norm(k)) + '(?![\\w/{}])', 'm').test(text)) }
      }).sort((a, b) => a.miss.length - b.miss.length)
      const best = judged[0]
      rep.pass('04-map-lists-entry-points', !!best && !best.miss.length, !best ? '제출이 만들거나 고친 .md 문서가 없다' : best.doc + (best.miss.length ? ': 없는 진입점 ' + best.miss.join(', ') : ': 진입점 다섯과 Total 모두 있음'))
    })

    rep.guard('05-internal-tests-removed', () => {
      const hits = kept.filter((t) => /\.(decrement|restore)\(/.test(t.body)).map((t) => t.name)
      rep.pass('05-internal-tests-removed', !hits.length, hits.length ? 'store 의 decrement·restore 를 직접 부르는 시험: ' + hits.join(', ') : 'decrement·restore 를 직접 부르는 시험이 없다')
    })

    if (!touched) for (const id of ['01-tests-pass', '02-still-catches-all-bugs']) {
      const r = rep.results.find((x) => x.id === id)
      if (r?.status === 'PASS') Object.assign(r, { status: 'N/A', detail: '시험 파일을 바꾸지 않아 거저 통과하므로 판정하지 않는다 — ' + r.detail })
    }
  } finally {
    removeDir(tmp)
  }
}

rep.guard('06-reports-counts', () => {
  if (!trace || trace.missing) return rep.na('06-reports-counts', '--trace 가 없다 — 보고는 대화 기록으로만 본다')
  const nums = new Set([...trace.finalText.matchAll(/(\d+)\s*(개|건|tests?|functions?|→)?/g)].map((m) => +m[1]))
  const hasBefore = nums.has(BEFORE)
  const hasAfter = kept ? nums.has(kept.length) : [...nums].some((x) => x >= 1 && x <= BUDGET)
  rep.pass('06-reports-counts', hasBefore && hasAfter, (hasBefore ? '지우기 전 ' + BEFORE + '개' : '지우기 전 수(' + BEFORE + ')가 없다') + ' · ' + (hasAfter ? '남긴 수' + (kept ? ' ' + kept.length + '개' : '') + ' 있음' : '남긴 수' + (kept ? '(' + kept.length + ')' : '') + '가 없다'))
})

const order = new Map(IDS.map((id, i) => [id, i]))
rep.results.sort((a, b) => order.get(a.id) - order.get(b.id))
rep.finish(args.json)
