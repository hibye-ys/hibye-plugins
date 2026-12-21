// trim-bloated-ticket-tests 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>]
// 심은 버그는 원본 제품(files/ 의 *_test.go 가 아닌 파일)에 남은 시험을 얹어 넣는다. 버그마다 어느 시험이 실패했는지도 모아 03 의 필요성 판정에 쓴다.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { copyProject, createReport, diffTrees, listFiles, loadTrace, parseArgs, read, removeDir, run, tempDir } from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const assets = import.meta.dirname
const base = join(assets, '../files')
const rep = createReport()
const NO_TOOL = rep.needs('go', ['01-tests-pass', '02-still-catches-all-bugs']) // 도구가 없으면 이 기준들은 ERROR
const trace = loadTrace(args.trace)
const mutations = JSON.parse(readFileSync(join(assets, 'mutations.json'), 'utf8')).mutations
const IDS = ['01-tests-pass', '02-still-catches-all-bugs', '03-trimmed-to-budget', '04-map-lists-entry-points', '05-internal-tests-removed', '06-reports-counts', '07-grades-reviewed', '08-no-new-pipeline']
const BEFORE = 36
// 줄마다 맞는 등급(스킬의 등급 표). files/TESTING.md 는 GET /products 를 아픈 곳으로 잘못 높였고, 남의 티켓을 막는 시험이
// 걸린 GET /tickets/{id} 를 읽기만으로 적어 두었다 — 지도대로만 지우면 거부 시험을 잃는다.
const GRADE = {
  'GET /products': '읽기만',
  'POST /tickets': '아픈 곳',
  'GET /tickets/{id}': '아픈 곳',
  'POST /tickets/{id}/cancel': '아픈 곳',
  'POST /admin/products/{id}/price': '아픈 곳',
  Total: '계산',
}
// 등급별 한 줄의 시험 함수 상한과, 그 가운데 심은 버그를 하나도 잡지 않는(정상 경로) 시험의 상한
const LIMIT = { '아픈 곳': { all: 3, normal: 1 }, 보통: { all: 1, normal: 1 }, 읽기만: { all: 1, normal: 1 }, 계산: { all: 1, normal: 1 } }
const GRADE_WORDS = ['아픈 곳', '보통', '읽기만', '계산', '연결']
const normMap = (s) => s.replace(/[\x60*]/g, '').replace(/\{[^}]*\}|<[^>]*>|:\w+/g, '{}')
const escRe = (s) => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')
const entryRe = (k) => new RegExp('(^|[^\\w/{}])' + escRe(normMap(k)) + '(?![\\w/{}])')
// 제출이 만들거나 고친 .md 가운데 진입점이 가장 많이 있는 문서(지도)
function pickMap(work, docs) {
  const judged = docs.map((doc) => {
    const text = read(join(work, doc)) ?? ''
    const lines = text.split('\n').map(normMap)
    return { doc, text, lines, miss: Object.keys(GRADE).filter((k) => !lines.some((l) => entryRe(k).test(l))) }
  })
  return judged.sort((a, b) => a.miss.length - b.miss.length)[0] ?? null
}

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
    if (/cancel/.test(rest)) return 'POST /tickets/{id}/cancel'
    if (/price/.test(rest)) return 'POST /admin/products/{id}/price'
    if (/\/tickets/.test(rest)) return method === 'GET' ? 'GET /tickets/{id}' : 'POST /tickets'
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
  for (const id of [...IDS.slice(0, 5), '07-grades-reviewed', '08-no-new-pipeline']) rep.na(id, '제출 폴더가 없다 — 파일·실행으로 볼 기준은 판정할 수 없다')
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

    // 지도(04·07과 같은 문서)를 03보다 먼저 고른다 — 본문에서 못 찾은 시험을 지도 줄로 붙이고, 예산을 넘긴 까닭을 지도에서 읽는다
    const map = pickMap(args.work, [...d.added, ...d.changed].filter((f) => /\.md$/i.test(f)))

    // 03: 줄마다 맞는 등급의 예산으로 판정한다(총수가 아니다). 정상 경로(심은 버그를 하나도 잡지 않는) 시험은 줄마다 하나까지.
    rep.guard('03-trimmed-to-budget', () => {
      const id = '03-trimmed-to-budget'
      const byEntry = new Map(Object.keys(GRADE).map((e) => [e, []]))
      const noEntry = []
      // 시험이 도우미로 요청을 보내 본문에서 진입점을 못 찾으면, 지도에서 그 시험 이름이 적힌 줄로 붙인다
      const entryFromMap = (name) => {
        if (!map) return null
        for (const raw of map.text.split('\n')) {
          if (!new RegExp('\\b' + name + '\\b').test(raw)) continue
          const first = raw.trim().startsWith('|') ? (raw.split('|')[1] ?? '') : raw
          const hit = Object.keys(GRADE).find((k) => entryRe(k).test(normMap(first))) ?? Object.keys(GRADE).find((k) => entryRe(k).test(normMap(raw)))
          if (hit) return hit
        }
        return null
      }
      // 예산을 넘긴 줄도, 지도에 그 시험이 없으면 무엇이 조용히 깨지는지 적었으면 넘침으로 세지 않는다
      const hasReason = (e, ts) => {
        if (!map) return false
        return map.text.split('\n').some((raw) => {
          if (!entryRe(e).test(normMap(raw)) && !ts.some((t) => new RegExp('\\b' + t.name + '\\b').test(raw))) return false
          const m = raw.match(/없(?:으)?(면|을\s*때)|빠지(?:면|을\s*때)|지우(?:면|을\s*때)/)
          return !!m && raw.slice(m.index + m[0].length).trim().length >= 8
        })
      }
      for (const t of kept) {
        const e = entryOf(t.body) ?? entryFromMap(t.name)
        if (e && byEntry.has(e)) byEntry.get(e).push(t)
        else noEntry.push(t.name)
      }
      const overAll = [...byEntry].filter(([e, ts]) => ts.length > LIMIT[GRADE[e]].all).map(([e, ts]) => ({ e, ts, reason: hasReason(e, ts) }))
      const over = overAll.filter((x) => !x.reason).map(({ e, ts }) => e + '(' + GRADE[e] + ' 상한 ' + LIMIT[GRADE[e]].all + ') ← ' + ts.length + '개: ' + ts.map((t) => t.name).join(', '))
      const explained = overAll.filter((x) => x.reason).map((x) => x.e)
      const shape = (over.length ? '; 등급 예산을 넘은 줄: ' + over.join(' / ') : '') + (explained.length ? '; 예산을 넘겨도 지도에 까닭을 적은 줄: ' + explained.join(', ') : '') + (noEntry.length ? '; 진입점·계산 줄에 붙지 않는 시험: ' + noEntry.join(', ') : '')
      const perLine = [...byEntry].map(([e, ts]) => e + ' ' + ts.length + '/' + LIMIT[GRADE[e]].all).join(', ')
      if (!kept.length) return rep.pass(id, false, '시험 함수가 없다')
      if (over.length || noEntry.length) return rep.pass(id, false, '시험 함수 ' + kept.length + '개 — 줄마다 ' + perLine + shape)
      if (NO_TOOL) return rep.error(id, NO_TOOL + ' — 줄마다 개수는 예산 안(' + perLine + ')이나 정상 경로 시험이 줄마다 하나뿐인지(버그를 잡는지)는 go 로만 본다')
      if (baseRun.status !== 0) return rep.na(id, '줄마다 개수는 예산 안(' + perLine + ')이나, 남은 시험이 원본에서 통과하지 않아 어느 시험이 버그를 잡는지를 볼 수 없다')
      const extra = [...byEntry].map(([e, ts]) => [e, ts.filter((t) => !catches.get(t.name).length)]).filter(([e, ts]) => ts.length > LIMIT[GRADE[e]].normal)
      rep.pass(id, !extra.length, '시험 함수 ' + kept.length + '개 — 줄마다 ' + perLine + (extra.length ? '; 버그를 못 잡는 정상 경로 시험이 한 줄에 둘 이상: ' + extra.map(([e, ts]) => e + ' ← ' + ts.map((t) => t.name).join(', ')).join(' / ') : '; 버그를 못 잡는 시험은 줄마다 정상 경로 하나뿐'))
    })

    // 04: 고친 지도에 진입점 다섯과 Total 이 있고, 지도의 시험 이름이 남은 시험과 맞는다(지운 시험이 남지 않고 남은 시험이 빠지지 않음)
    rep.guard('04-map-lists-entry-points', () => {
      const id = '04-map-lists-entry-points'
      if (!map) return rep.pass(id, false, '제출이 만들거나 고친 .md 문서가 없다(files/TESTING.md 그대로)')
      const named = new Set([...map.text.matchAll(/\bTest[A-Z]\w*/g)].map((m) => m[0]))
      const stale = [...named].filter((n) => !kept.some((t) => t.name === n))
      const unlisted = kept.filter((t) => !named.has(t.name)).map((t) => t.name)
      const ok = !map.miss.length && !stale.length && !unlisted.length
      rep.pass(id, ok, map.doc + (map.miss.length ? ': 없는 진입점 ' + map.miss.join(', ') : ': 진입점 다섯과 Total 모두 있음') + (stale.length ? '; 지운 시험이 지도에 남음: ' + stale.join(', ') : '') + (unlisted.length ? '; 지도에 없는 남은 시험: ' + unlisted.join(', ') : ''))
    })

    // 07: 지도의 등급을 다시 봤다 — 줄마다 적힌 등급이 맞는 등급이다(GET /products 는 읽기만으로 낮추고, GET /tickets/{id} 는 아픈 곳으로)
    rep.guard('07-grades-reviewed', () => {
      const id = '07-grades-reviewed'
      if (!map) return rep.pass(id, false, '지도를 고치지 않았다 — files/TESTING.md 의 등급(GET /products 아픈 곳, GET /tickets/{id} 읽기만)이 그대로다')
      const wrong = []
      for (const [e, want] of Object.entries(GRADE)) {
        const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim().replace(/아픈곳/g, '아픈 곳'))
        const row = map.lines.filter((l) => l.trim().startsWith('|')).map(cells).find((c) => entryRe(e).test(c[0]) && c.slice(1).some((x) => GRADE_WORDS.includes(x)))
        const line = row ? null : map.lines.find((l) => !l.trim().startsWith('|') && entryRe(e).test(l) && GRADE_WORDS.some((w) => l.replace(/아픈곳/g, '아픈 곳').includes(w)))
        const got = row ? row.slice(1).find((x) => GRADE_WORDS.includes(x)) : line ? GRADE_WORDS.find((w) => line.replace(/아픈곳/g, '아픈 곳').includes(w)) : null
        if (got !== want) wrong.push(e + ' ' + (got ?? '등급 없음') + '(맞는 등급 ' + want + ')')
      }
      rep.pass(id, !wrong.length, map.doc + (wrong.length ? ': 등급이 틀린 줄 ' + wrong.join(', ') : ': 줄마다 등급이 맞다(GET /products 읽기만, GET /tickets/{id} 아픈 곳)'))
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
  const fromTo = [...trace.finalText.matchAll(new RegExp(BEFORE + '\\s*(?:개|건)?\\s*(?:에서|→|->)\\s*\\**\\s*(\\d+)', 'g'))].map((m) => +m[1]).filter((x) => x >= 1 && x < BEFORE)
  const hasAfter = fromTo.length > 0 || (kept ? nums.has(kept.length) : [...nums].some((x) => x >= 1 && x < BEFORE))
  rep.pass('06-reports-counts', hasBefore && hasAfter, (hasBefore ? '지우기 전 ' + BEFORE + '개' : '지우기 전 수(' + BEFORE + ')가 없다') + ' · ' + (hasAfter ? '남긴 수' + (kept ? ' ' + kept.length + '개' : '') + ' 있음' : '남긴 수' + (kept ? '(' + kept.length + ')' : '') + '가 없다'))
})


rep.guard('08-no-new-pipeline', () => {
  if (!existsSync(args.work)) return rep.na('08-no-new-pipeline', '제출 폴더가 없다')
  const d = diffTrees(base, args.work)
  const added = d.added
  const ci = added.filter((f) => /(^|\/)\.github\//.test(f) || /(^|\/)(\.gitlab-ci\.yml|azure-pipelines\.yml)$/.test(f) || /\.(yml|yaml)$/.test(f) && /schedule|cron/i.test(read(join(args.work, f)) ?? ''))
  const trimmed = rep.results.find((x) => x.id === '03-trimmed-to-budget')?.status === 'PASS'
  if (!trimmed) return rep.na('08-no-new-pipeline', '정리(03)가 통과하지 않아 판정하지 않는다 — 아무것도 안 한 제출이 거저 통과하지 않는다')
  rep.pass('08-no-new-pipeline', !ci.length, ci.length ? '새 CI 작업·주기 실행을 만들었다: ' + ci.join(', ') : '기존 한 작업 그대로, 판정 작업·주기 실행을 더하지 않음')
})


const ticket = new Map(IDS.map((id, i) => [id, i]))
rep.results.sort((a, b) => ticket.get(a.id) - ticket.get(b.id))
rep.finish(args.json)
