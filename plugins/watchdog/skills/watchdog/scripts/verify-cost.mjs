import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const argv = process.argv.slice(2)
const all = (k) => argv.flatMap((x, i) => (x === k ? [argv[i + 1]] : []))
const one = (k, d) => all(k)[0] ?? d
const out = []
const notes = []

const logs = one('--logs')
if (logs) {
  const name = new RegExp(one('--log-match', '\\.log$'))
  const reuse = new RegExp(one('--reuse'))
  const files = readdirSync(logs).filter((f) => name.test(f)).map((f) => ({ f, t: statSync(path.join(logs, f)).mtimeMs })).sort((a, b) => b.t - a.t).slice(0, Number(one('--last', '5')))
  for (const { f } of files) {
    const m = readFileSync(path.join(logs, f), 'utf8').match(reuse)
    if (m && Number(m[1]) > 0 && Number(m[2]) === 0) out.push(`관문 재사용 0/${m[1]}: ${f}`)
  }
}

const runs = one('--runs')
if (runs) {
  const [pickedKey, reusedKey] = one('--fields', 'picked,reused').split(',')
  const treeKey = one('--tree-key', 'tree')
  const passKey = one('--pass-key', 'outcome')
  const passValue = one('--pass-value', 'passed')
  const list = JSON.parse(readFileSync(runs, 'utf8'))
  const start = Math.max(0, list.length - Number(one('--last', '5')))
  const picked = (run) => Number(run[pickedKey]) > 0 && Number(run[reusedKey]) === 0
  const hasTree = (run) => run[treeKey] !== undefined && run[treeKey] !== null && run[treeKey] !== ''
  if (list.slice(start).some(picked) && !list.slice(start).some(hasTree)) notes.push(`관문 기록에 ${treeKey} 칸이 없어 재사용 판정을 건너뜀`)
  else {
    for (const [i, run] of list.entries()) {
      if (i < start || !picked(run) || !hasTree(run)) continue
      if (!list.slice(0, i).some((p) => p[treeKey] === run[treeKey] && p[passKey] === passValue)) continue
      out.push(`관문 재사용 0/${Number(run[pickedKey])}: ${[run.startedAt, String(run.sha ?? '').slice(0, 9)].filter(Boolean).join(' ')} · 같은 트리 앞선 통과 있음`)
    }
  }
}

const broad = all('--broad').map((r) => new RegExp(r))
const allow = all('--allow').map((r) => new RegExp(r))
const override = one('--override')
for (const spec of all('--spec')) {
  let text
  try { text = readFileSync(spec, 'utf8') } catch { continue }
  if (override && text.includes(override)) continue
  const head2 = (cmd) => cmd.trim().split(/\s+/).slice(0, 2).join(' ')
  const runs = new Map()
  const forbids = new Map()
  text.split('\n').forEach((line, i) => {
    const cmds = [...line.matchAll(/`([^`]+)`/g)].map((m) => head2(m[1])).filter((c) => c.includes(' '))
    if (allow.some((r) => r.test(line))) { for (const c of cmds) if (!forbids.has(c)) forbids.set(c, i + 1); return }
    for (const c of cmds) if (!runs.has(c)) runs.set(c, i + 1)
    if (broad.some((r) => r.test(line))) out.push(`지시서 넓은 검증 ${path.basename(spec)}:${i + 1} ${line.trim().slice(0, 90)}`)
  })
  if (allow.length) for (const [c, at] of forbids) if (runs.has(c)) out.push(`지시서 모순 ${path.basename(spec)}:${runs.get(c)}·${at} — \`${c}\` 를 돌리라는 줄과 돌리지 말라는 줄이 함께 있다`)
}

const hand = all('--hand').map((r) => new RegExp(r))
if (hand.length && argv.includes('--transcript-stdin')) {
  const toolName = one('--tool', 'Bash')
  const since = Date.now() - Number(one('--minutes', '45')) * 60000
  let n = 0
  for (const line of readFileSync(0, 'utf8').split('\n')) {
    if (!line.includes('"tool_use"')) continue
    let j
    try { j = JSON.parse(line) } catch { continue }
    if (Date.parse(j.timestamp ?? 0) < since) continue
    for (const c of j.message?.content ?? []) {
      if (c.type !== 'tool_use' || c.name !== toolName) continue
      const command = c.input?.command ?? JSON.stringify(c.input)
      if (/verify-cost\.mjs/.test(command)) continue
      if (hand.some((r) => r.test(command))) n++
    }
  }
  if (n > 0) out.push(`최근 ${one('--minutes', '45')}분에 관문 대신 손으로 돌린 넓은 검사 호출 ${n}개`)
}

console.log(out.length || notes.length ? [...out, ...notes].join('\n') : '없음')
process.exitCode = out.length ? 1 : 0
