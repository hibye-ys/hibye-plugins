import { readFileSync, existsSync, readdirSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { readRows, readFinished, isDone, readPrs, readNow, readHead, readSpecDecisions, readDirections, normalizeText, DIRECTION_EXEMPT, planFiles } from './lib/plan.mjs'

// 두 파일 꼴(plan.md 머리·"지금" 줄·지시, spec.md 방향·결정 줄)과 옛 꼴(status.md·inject.md·decisions.md)을 모두 읽는다.
// 주지 않았거나 없는 파일에 걸린 검사만 건너뛴다.
const argv = process.argv.slice(2)
const all = (k) => argv.flatMap((x, i) => (x === k ? [argv[i + 1]] : []))
const dir = all('--dir')[0]
const fromDir = dir ? { '--status': planFiles(dir).head, ...Object.fromEntries(['plan', 'inject', 'decisions', 'spec'].map((k) => ['--' + k, path.join(dir, k + '.md')])) } : {}
const one = (k) => all(k)[0] ?? fromDir[k]
const have = (k) => { const f = one(k); return f && existsSync(f) ? f : null }
const lines = (f) => readFileSync(f, 'utf8').split('\n')
const out = []

const statusPath = have('--status')
const planPath = have('--plan')
const head = statusPath ? readHead(statusPath) : { old: false }
const now = planPath ? readNow(planPath) : null
const rows = planPath ? readRows(planPath) : []
const finished = planPath ? readFinished(planPath) : new Set()

// 지금을 말하는 줄: 옛 꼴은 status 머리(지금 단계·다음 한 가지·점검), 새 꼴은 plan "지금" 줄.
const nowLines = [
  ...['지금 단계', '다음 한 가지', '점검'].filter((k) => head[k]).map((k) => ({ who: '상태 머리', text: head[k].text })),
  ...(now ? [{ who: '지금 줄', text: now.text }] : []),
]
// PR 번호와 기다림 낱말은 같은 마디(· 로 나뉜 조각) 안에서만 잇는다. "올림" 은 지난 일이라 보지 않는다.
const segs = nowLines.flatMap((l) => l.text.split(/\s*·\s*/).map((s) => ({ l, s, nums: [...s.matchAll(/#(\d+)/g)].map((m) => Number(m[1])) }))).filter((x) => x.nums.length && /대기|CI|진행|막힘|검토/.test(x.s))
if (segs.length) {
  const prs = readPrs(one('--prs'))
  for (const { l, s, nums } of segs) for (const n of nums) {
    const st = prs.get(n)
    if (st === 'MERGED' || st === 'CLOSED') out.push(`${l.who}: #${n} 은 ${st} 인데 "${s.slice(0, 60)}"`)
  }
}
if (now) {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const named = [...new Set((now.body.split(' — ')[0].match(/[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*/g) ?? []).filter((x) => byId.has(x) || finished.has(x)))]
  if (named.length && named.every((x) => finished.has(x) || isDone(byId.get(x).state))) out.push(`지금 줄: ${named.join('·')} 은 끝남인데 "${now.text.slice(0, 60)}"`)
} else if (planPath && statusPath && !head.old && ('작업 id' in head || '상태' in head)) {
  out.push('지금 줄 없음: plan.md 과업 표 위에 "지금: <과업 id> — <다음 행동 또는 기다리는 조건>" 한 줄이 없고 status 머리에도 지금 단계가 없다')
}

const decisions = []
const decisionsPath = have('--decisions')
if (decisionsPath) {
  for (const l of lines(decisionsPath)) {
    const h = l.match(/^## (d\d+) · (\d{4}-\d{2}-\d{2})(?: · (.*))?\s*$/)
    if (h) decisions.push({ no: h[1], date: h[2], title: h[3] ?? '', body: [] })
    else if (decisions.length && !l.startsWith('## ')) decisions.at(-1).body.push(l)
  }
}
const specPath = have('--spec')
const specDecisions = specPath ? readSpecDecisions(specPath) : []
const changed = new Map()
for (const d of decisions) {
  const m = d.title.match(/^(d\d+(?:\s*·\s*d\d+)*)\s*바꿈/)
  if (m) for (const k of m[1].match(/d\d+/g)) changed.set(k, d.no)
}
for (const d of specDecisions) {
  const m = d.text.match(/(D\d+(?:\s*·\s*D\d+)*)\s*바꿈/)
  if (d.kind === 'settled' && m) for (const k of m[1].match(/D\d+/g)) if (k !== d.no) changed.set(k, d.no)
}
const directivesPath = all('--inject').length || !dir ? have('--inject') : planFiles(dir).directives
if (directivesPath && existsSync(directivesPath) && changed.size) {
  let on = false
  for (const l of lines(directivesPath)) {
    if (l.startsWith('## ')) { on = l.startsWith('## 지시'); continue }
    if (!on || !l.startsWith('- ')) continue
    for (const g of l.matchAll(/\(([^)]*)\)/g)) {
      for (const k of g[1].match(/[dD]\d+/g) ?? []) if (changed.has(k)) out.push(`지시 줄 "${l.slice(2).trim().slice(0, 40)}" 의 ${k} 은 ${changed.get(k)} 이 바꿈`)
    }
  }
}

const blameDate = (row) => {
  try {
    const o = execFileSync('git', ['blame', '--porcelain', '-L', `${row.line},${row.line}`, '--', path.basename(planPath)], { cwd: path.dirname(path.resolve(planPath)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    const t = o.match(/^author-time (\d+)/m)
    return t ? new Date(Number(t[1]) * 1000).toISOString().slice(0, 10) : null
  } catch { return null }
}
const settled = new Map()
const idRe = (id) => new RegExp('(?<![A-Za-z0-9-])' + id.replace(/[-]/g, '\\-') + '(?![A-Za-z0-9-])')
for (const r of rows) {
  if (isDone(r.state) || !/정할 것|결정 필요|물을 것|답 필요/.test(r.state)) continue
  const hit = specDecisions.filter((d) => d.kind === 'settled' && idRe(r.id).test(d.text)).at(-1)
  if (!hit) continue
  settled.set(r.id, hit.no)
  out.push(`${r.id}: 상태칸이 "${r.state.slice(0, 30)}" 인데 ${hit.no} 이 다룸 — 읽고 상태칸을 고친다`)
}
if (decisions.length) {
  for (const r of rows) {
    if (settled.has(r.id) || isDone(r.state) || !/정할 것|결정 필요|물을 것|답 필요/.test(r.state)) continue
    const re = new RegExp('(?<![A-Za-z0-9-])' + r.id.replace(/[-]/g, '\\-') + '(?![A-Za-z0-9-])')
    const since = blameDate(r)
    const hit = decisions.filter((d) => re.test(d.body.join('\n')) && (!since || d.date >= since)).at(-1)
    if (!hit) continue
    settled.set(r.id, hit.no)
    out.push(`${r.id}: 상태칸이 "${r.state.slice(0, 30)}" 인데 ${hit.no} 이 다룸 — 읽고 상태칸을 고친다`)
  }
}

for (const f of all('--file')) {
  if (!existsSync(f)) continue
  lines(f).forEach((l, i) => {
    for (const id of settled.keys()) {
      const re = new RegExp('(?<![A-Za-z0-9-])' + id.replace(/[-]/g, '\\-') + '(?![A-Za-z0-9-])')
      if (re.test(l)) out.push(`${path.basename(f)}:${i + 1} 이 이미 정한 ${id} 를 다시 묻는다`)
    }
  })
}

// 일꾼 카드(tasks/*.md)에 방향 줄이 그대로 없으면 낸다(가5). "방향: 해당 없음" 을 적은 카드는 넘긴다.
const directionsFrom = all('--inject').length || !dir ? have('--inject') : planFiles(dir).directions
const directions = directionsFrom && existsSync(directionsFrom) ? readDirections(readFileSync(directionsFrom, 'utf8')) : []
if (directions.length && dir) {
  let cards = []
  try { cards = readdirSync(path.join(dir, 'tasks')).filter((f) => f.endsWith('.md')).sort() } catch { cards = [] }
  for (const card of cards) {
    const text = readFileSync(path.join(dir, 'tasks', card), 'utf8')
    if (DIRECTION_EXEMPT.test(text)) continue
    const has = normalizeText(text)
    const miss = directions.filter((d) => !has.includes(d.key))
    if (miss.length) out.push(`카드 ${card}: 방향 ${miss.length}줄이 없다 — ${miss.map((d) => d.line.slice(2, 50)).join(' / ')}`)
  }
}

// 기록 문서(spec·plan, 옛 꼴이면 inject.md·decisions.md 도)가 지난 점검 뒤 늘어난 줄 수(가5) — 바뀐 결정을 고쳐 쓰지 않고 덧붙였나,
// 적지 않을 말(반응·질문·오타 답·한 번짜리 명령)을 적었나는 점검 세션이 바뀐 줄을 보고 가린다. 꼴(옛·새)로는 가리지 않는다.
// 지난 점검 시각은 --since, 없으면 계획 폴더 저장소의 <git-dir>/work-context/checker.json 의 at. 그 시각 전 마지막 커밋의 파일과
// 지금 파일(커밋 안 한 변경 포함)의 빈 줄 아닌 줄 수를 견준다. 그 커밋에 없던 파일은 새로 만든 것이라 세지 않는다.
const records = ['--spec', '--inject', '--plan', '--decisions'].map(have).filter(Boolean)
if (records.length) {
  let since = all('--since')[0]
  if (!since) { try { since = JSON.parse(readFileSync(path.join(gitIn(records[0], ['rev-parse', '--absolute-git-dir']).trim(), 'work-context', 'checker.json'), 'utf8')).at } catch {} }
  if (since) for (const f of records) {
    const g = growth(f, since)
    if (g) out.push(`기록 문서 자람 · ${path.basename(f)} +${g.n}줄(지난 점검 뒤)${g.shown.length ? ' — 바뀐 줄:' : ''}` + g.shown.map((l) => '\n  ' + l).join(''))
  }
}
function gitIn(file, args) { return execFileSync('git', args, { cwd: path.dirname(path.resolve(file)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }) }
function growth(file, since) {
  const abs = realpathSync(path.resolve(file))
  let base, before
  try {
    const top = gitIn(file, ['rev-parse', '--show-toplevel']).trim()
    base = gitIn(file, ['log', '-1', '--format=%H', '--before=' + since]).trim()
    if (!base) return null
    before = gitIn(file, ['show', base + ':' + path.relative(top, abs).split(path.sep).join('/')])
  } catch { return null }
  const count = (t) => t.split('\n').filter((l) => l.trim()).length
  const n = count(readFileSync(abs, 'utf8')) - count(before)
  if (n <= 0) return null
  // 바뀐 줄: 더한 줄은 새 파일의 줄 번호와, 뺀 줄(고쳐 쓴 줄의 옛 글)은 그대로. 길면 앞 14줄만.
  const shown = []
  let at = 0
  try {
    for (const l of gitIn(file, ['diff', '--unified=0', '--no-color', base, '--', abs]).split('\n')) {
      const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/)
      if (h) { at = Number(h[1]); continue }
      if (l.startsWith('+++') || l.startsWith('---')) continue
      if (l.startsWith('+')) { if (l.slice(1).trim()) shown.push(`더함 ${at}: ${l.slice(1).trim().slice(0, 140)}`); at++ }
      else if (l.startsWith('-') && l.slice(1).trim()) shown.push(`뺌: ${l.slice(1).trim().slice(0, 140)}`)
    }
  } catch {}
  return { n, shown: shown.length > 14 ? [...shown.slice(0, 14), `… 외 ${shown.length - 14}줄`] : shown }
}

console.log(out.length ? out.join('\n') : '없음')
process.exitCode = out.length ? 1 : 0
