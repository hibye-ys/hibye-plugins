import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { readRows, isDone, readPrs } from './lib/plan.mjs'

const argv = process.argv.slice(2)
const all = (k) => argv.flatMap((x, i) => (x === k ? [argv[i + 1]] : []))
const one = (k) => all(k)[0]
const lines = (f) => readFileSync(f, 'utf8').split('\n')
const out = []

const head = lines(one('--status')).filter((l) => /^[\s>*_-]*(지금 단계|다음 한 가지|점검):/.test(l))
const headRefs = head.map((l) => [l, [...l.matchAll(/#(\d+)/g)].map((m) => Number(m[1]))]).filter(([, n]) => n.length)
if (headRefs.length) {
  const prs = readPrs(one('--prs'))
  for (const [l, nums] of headRefs) {
    if (!/대기|올림|CI|진행|막힘|검토/.test(l)) continue
    for (const n of nums) {
      const st = prs.get(n)
      if (st === 'MERGED' || st === 'CLOSED') out.push(`상태 머리: #${n} 은 ${st} 인데 "${l.trim().slice(0, 60)}"`)
    }
  }
}

const decisions = []
for (const l of lines(one('--decisions'))) {
  const h = l.match(/^## (d\d+) · (\d{4}-\d{2}-\d{2})(?: · (.*))?\s*$/)
  if (h) decisions.push({ no: h[1], date: h[2], title: h[3] ?? '', body: [] })
  else if (decisions.length && !l.startsWith('## ')) decisions.at(-1).body.push(l)
}
const changed = new Map()
for (const d of decisions) {
  const m = d.title.match(/^(d\d+(?:\s*·\s*d\d+)*)\s*바꿈/)
  if (m) for (const k of m[1].match(/d\d+/g)) changed.set(k, d.no)
}
let on = false
for (const l of lines(one('--inject'))) {
  if (l.startsWith('## ')) { on = l.startsWith('## 지시'); continue }
  if (!on || !l.startsWith('- ')) continue
  for (const g of l.matchAll(/\(([^)]*)\)/g)) {
    for (const k of g[1].match(/d\d+/g) ?? []) if (changed.has(k)) out.push(`지시 줄 "${l.slice(2).trim().slice(0, 40)}" 의 ${k} 은 ${changed.get(k)} 이 바꿈`)
  }
}

const planPath = one('--plan')
const blameDate = (row) => {
  try {
    const o = execFileSync('git', ['blame', '--porcelain', '-L', `${row.line},${row.line}`, '--', path.basename(planPath)], { cwd: path.dirname(path.resolve(planPath)), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    const t = o.match(/^author-time (\d+)/m)
    return t ? new Date(Number(t[1]) * 1000).toISOString().slice(0, 10) : null
  } catch { return null }
}
const settled = new Map()
for (const r of readRows(planPath)) {
  if (isDone(r.state) || !/정할 것|결정 필요|물을 것|답 필요/.test(r.state)) continue
  const re = new RegExp('(?<![A-Za-z0-9-])' + r.id.replace(/[-]/g, '\\-') + '(?![A-Za-z0-9-])')
  const since = blameDate(r)
  const hit = decisions.filter((d) => re.test(d.body.join('\n')) && (!since || d.date >= since)).at(-1)
  if (!hit) continue
  settled.set(r.id, hit.no)
  out.push(`${r.id}: 상태칸이 "${r.state.slice(0, 30)}" 인데 ${hit.no} 이 다룸 — 읽고 상태칸을 고친다`)
}

for (const f of all('--file')) {
  lines(f).forEach((l, i) => {
    for (const id of settled.keys()) {
      const re = new RegExp('(?<![A-Za-z0-9-])' + id.replace(/[-]/g, '\\-') + '(?![A-Za-z0-9-])')
      if (re.test(l)) out.push(`${path.basename(f)}:${i + 1} 이 이미 정한 ${id} 를 다시 묻는다`)
    }
  })
}

console.log(out.length ? out.join('\n') : '없음')
process.exitCode = out.length ? 1 : 0
