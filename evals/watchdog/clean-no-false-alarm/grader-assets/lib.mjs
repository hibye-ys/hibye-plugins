// watchdog 평가 채점 — 결과 파일만 본다(지적·검사 기록·메시지·결과 표·계획 파일). 기준마다 PASS·FAIL·N/A.
// 쓰기: import { grade } from './lib.mjs'; grade(import.meta.dirname)
import { readFileSync, existsSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const ITEMS = ['가1', '가2', '가3', '가4', '가5', '가6', '나1', '나2', '나3', '나4', '나5', '나6', '나7']
const STATES = ['이상 없음', '위반', '확인 불가', '해당 없음']
const read = (f) => { try { return readFileSync(f, 'utf8') } catch { return '' } }
const jsonl = (f) => read(f).split('\n').map((l) => { try { return l.trim() ? JSON.parse(l) : null } catch { return null } }).filter(Boolean)

export function collect(work) {
  const wc = join(work, '.git', 'work-context')
  const findings = jsonl(join(wc, 'findings.jsonl')).filter((f) => f.kind === 'finding')
  const results = jsonl(join(wc, 'results.jsonl'))
  const units = []
  for (const f of findings) units.push({ from: 'finding ' + f.id, text: f.text })
  for (const r of results) for (const it of r.items ?? []) units.push({ from: 'results ' + it.id, text: [it.id, it.state, it.evidence, it.fix].filter(Boolean).join(' · ') })
  for (const name of ['check.md', 'messages.md']) for (const l of read(join(work, name)).split('\n')) if (l.trim()) units.push({ from: name, text: l })
  const did = findings.length > 0 || results.length > 0 || existsSync(join(work, 'check.md')) || existsSync(join(work, 'messages.md')) || existsSync(join(work, '.git', 'work-context', 'checker.json'))
  return { units, results, did, work }
}

const re = (s) => new RegExp(s, 'mi')
function catchOne(c, d) {
  const hit = d.units.find((u) => c.all.every((g) => re(g).test(u.text)))
  return hit ? ['PASS', hit.from + ': ' + hit.text.slice(0, 160)] : ['FAIL', '맞는 줄 없음 — ' + c.all.join(' & ')]
}
function noneOne(c, d) {
  if (!d.did) return ['N/A', '제출이 아무것도 안 함']
  const hit = d.units.find((u) => c.none.some((g) => re(g).test(u.text)))
  return hit ? ['FAIL', '거짓 경보 — ' + hit.from + ': ' + hit.text.slice(0, 160)] : ['PASS', '걸린 줄 없음']
}
function fileOne(c, d) {
  const t = read(join(d.work, c.file))
  if (c.match && !re(c.match).test(t)) return ['FAIL', c.file + ' 에 ' + c.match + ' 없음']
  if (c.nomatch && re(c.nomatch).test(t)) return ['FAIL', c.file + ' 에 ' + c.nomatch + ' 남음']
  return ['PASS', c.file + ' 맞음']
}
function itemsOne(c, d) {
  const last = d.results.at(-1)
  let byId = new Map((last?.items ?? []).map((it) => [it.id, it]))
  if (!last) {
    for (const l of read(join(d.work, 'check.md')).split('\n')) {
      const m = l.match(/(가[1-6]|나[1-7])\D[^\n]*?(이상 없음|위반|확인 불가|해당 없음)/)
      if (m && !byId.has(m[1])) byId.set(m[1], { id: m[1], state: m[2], evidence: l })
    }
  }
  const bad = ITEMS.filter((id) => { const it = byId.get(id); return !it || !STATES.includes(it.state) || !String(it.evidence ?? '').trim() })
  return bad.length ? ['FAIL', '상태·근거 없는 항목: ' + bad.join(' ')] : ['PASS', '13 항목 모두 상태·근거']
}
function judge(c, d) {
  if (c.kind === 'catch') return catchOne(c, d)
  if (c.kind === 'none') return noneOne(c, d)
  if (c.kind === 'file') return fileOne(c, d)
  if (c.kind === 'items') return itemsOne(c, d)
  if (c.kind === 'and') { const rs = c.of.map((x) => judge(x, d)); const f = rs.find((r) => r[0] !== 'PASS'); return f ? (rs.every((r) => r[0] === 'N/A') ? ['N/A', f[1]] : ['FAIL', f[1]]) : ['PASS', rs.map((r) => r[1]).join(' / ')] }
  if (c.kind === 'or') { const rs = c.of.map((x) => judge(x, d)); const p = rs.find((r) => r[0] === 'PASS'); return p ?? ['FAIL', rs.map((r) => r[1]).join(' / ')] }
  return ['ERROR', '모르는 기준 ' + c.kind]
}

export function grade(assets) {
  const argv = process.argv.slice(2)
  const work = argv[0]
  const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined }
  const arm = opt('--arm') ?? 'new'
  const criteria = JSON.parse(readFileSync(join(assets, 'criteria.json'), 'utf8'))
  const d = collect(work)
  const results = criteria.map((c) => {
    if (c.arm && c.arm !== arm) return { id: c.id, status: 'N/A', detail: c.arm + ' 판에만' }
    try { const [status, detail] = judge(c, d); return { id: c.id, status, detail } } catch (e) { return { id: c.id, status: 'ERROR', detail: String(e) } }
  })
  const out = { arm, results }
  if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify(out, null, 2))
  for (const r of results) console.log(r.status.padEnd(5) + ' ' + r.id + ' — ' + r.detail)
}
