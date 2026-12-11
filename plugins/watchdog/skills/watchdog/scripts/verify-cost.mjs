import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const argv = process.argv.slice(2)
const all = (k) => argv.flatMap((x, i) => (x === k ? [argv[i + 1]] : []))
const one = (k, d) => all(k)[0] ?? d
const out = []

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
  const list = JSON.parse(readFileSync(runs, 'utf8'))
  for (const run of list.slice(-Number(one('--last', '5')))) {
    const picked = Number(run[pickedKey])
    if (picked > 0 && Number(run[reusedKey]) === 0) out.push(`관문 재사용 0/${picked}: ${[run.startedAt, String(run.sha ?? '').slice(0, 9)].filter(Boolean).join(' ')}`)
  }
}

const broad = all('--broad').map((r) => new RegExp(r))
const allow = all('--allow').map((r) => new RegExp(r))
const override = one('--override')
for (const spec of all('--spec')) {
  let text
  try { text = readFileSync(spec, 'utf8') } catch { continue }
  if (override && text.includes(override)) continue
  text.split('\n').forEach((line, i) => {
    if (allow.some((r) => r.test(line))) return
    if (broad.some((r) => r.test(line))) out.push(`지시서 넓은 검증 ${path.basename(spec)}:${i + 1} ${line.trim().slice(0, 90)}`)
  })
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
    for (const c of j.message?.content ?? []) if (c.type === 'tool_use' && c.name === toolName && hand.some((r) => r.test(c.input?.command ?? JSON.stringify(c.input)))) n++
  }
  if (n > 0) out.push(`최근 ${one('--minutes', '45')}분에 관문 대신 손으로 돌린 넓은 검사 호출 ${n}개`)
}

console.log(out.length ? out.join('\n') : '없음')
process.exitCode = out.length ? 1 : 0
