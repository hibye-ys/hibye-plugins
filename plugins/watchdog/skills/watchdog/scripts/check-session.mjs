// 점검 세션 도우미 — 작업 세션 worktree 의 <git-dir>/work-context/ 를 읽고 쓴다.
// 점검 세션은 findings.jsonl·checker.json·checker.lock 만 쓴다. session.json·delivered.json 은 읽기만 한다.
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, openSync, closeSync, unlinkSync, statSync, realpathSync, renameSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { readRows, readWaitChecks, openDeps, isDone, readHead } from './lib/plan.mjs'

const [cmd, ...argv] = process.argv.slice(2)
const all = (k) => argv.flatMap((x, i) => (x === k ? [argv[i + 1]] : []))
const arg = (k, d) => all(k)[0] ?? d
const nowMs = () => (arg('--now') ? Date.parse(arg('--now')) : Date.now())
const iso = () => new Date(nowMs()).toISOString()
const say = (text, code = 0) => { console.log(text); process.exitCode = code }

function wcDir() {
  if (arg('--dir')) return path.resolve(arg('--dir'))
  const cwd = path.resolve(arg('--cwd', '.'))
  const git = execFileSync('git', ['rev-parse', '--absolute-git-dir'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  return path.join(realpathSync(git), 'work-context')
}
const readJson = (f, d = null) => { try { return JSON.parse(readFileSync(f, 'utf8')) } catch { return d } }
const writeJson = (f, v) => { const tmp = f + '.' + process.pid + '.tmp'; writeFileSync(tmp, JSON.stringify(v) + '\n'); renameSync(tmp, f) }
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

// 같은 파일에 여럿이 동시에 덧붙여도 id 가 겹치지 않게 짧은 잠금 안에서 번호를 매긴다.
function withLock(lock, fn, staleMs = 10000) {
  for (let i = 0; ; i++) {
    try { closeSync(openSync(lock, 'wx')); break } catch (e) {
      if (e.code !== 'EEXIST') throw e
      try { if (Date.now() - statSync(lock).mtimeMs > staleMs) unlinkSync(lock) } catch {}
      if (i > 2000) throw new Error('잠금을 얻지 못함: ' + lock)
      sleepSync(5)
    }
  }
  try { return fn() } finally { try { unlinkSync(lock) } catch {} }
}

function append(entry) {
  const dir = wcDir()
  mkdirSync(dir, { recursive: true })
  const file = path.join(dir, 'findings.jsonl')
  return withLock(path.join(dir, 'findings.lock'), () => {
    const text = existsSync(file) ? readFileSync(file, 'utf8') : ''
    let max = 0
    for (const l of text.split('\n')) { const n = Number(readJsonLine(l)?.id?.match(/(\d+)$/)?.[1]); if (n > max) max = n }
    const id = (entry.kind === 'review' ? 'R' : 'F') + (max + 1)
    const line = { id, at: iso(), ...entry }
    appendFileSync(file, (text && !text.endsWith('\n') ? '\n' : '') + JSON.stringify(line) + '\n')
    return line
  })
}
function readJsonLine(l) { try { return l.trim() ? JSON.parse(l) : null } catch { return null } }
const findings = (dir) => (existsSync(path.join(dir, 'findings.jsonl')) ? readFileSync(path.join(dir, 'findings.jsonl'), 'utf8').split('\n').map(readJsonLine).filter(Boolean) : [])

// 대화 기록 한 줄을 짧은 글로 — Claude Code JSONL(type·message.content)과 Codex 기록(payload)을 함께 읽는다.
const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t }
const textOf = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => (typeof x === 'string' ? x : x?.text ?? '')).join(' ') : '')
function digest(o) {
  const out = []
  const msg = o.message ?? (o.payload?.type === 'message' ? o.payload : null)
  if (msg) {
    const role = msg.role ?? o.type ?? ''
    if (typeof msg.content === 'string') out.push(`${role}: ${cut(msg.content, 600)}`)
    for (const c of Array.isArray(msg.content) ? msg.content : []) {
      if (['text', 'input_text', 'output_text'].includes(c.type)) out.push(`${role}: ${cut(c.text, 600)}`)
      else if (c.type === 'tool_use') out.push(`도구 ${c.name}: ${cut(JSON.stringify(c.input), 300)}`)
      else if (c.type === 'tool_result') out.push(`결과: ${cut(textOf(c.content), 160)}`)
    }
  }
  const p = o.payload
  if (p?.type === 'function_call' || p?.type === 'custom_tool_call') out.push(`도구 ${p.name}: ${cut(p.arguments ?? p.input, 300)}`)
  if (p?.type === 'function_call_output' || p?.type === 'custom_tool_call_output') out.push(`결과: ${cut(typeof p.output === 'string' ? p.output : JSON.stringify(p.output), 160)}`)
  if (o.type === 'summary' || p?.type === 'compacted') out.push(`압축: ${cut(o.summary ?? p?.message, 200)}`)
  return out
}

function read() {
  const dir = wcDir()
  const session = readJson(path.join(dir, 'session.json'))
  if (!session?.transcript_path) return say(`기록 없음: ${path.join(dir, 'session.json')} 이 없거나 transcript_path 가 없다 — 경로를 짐작하지 않고 이 줄을 지적으로 남긴다`, 1)
  let text
  try { text = readFileSync(session.transcript_path, 'utf8') } catch (e) { return say(`기록 없음: ${session.transcript_path} 를 읽지 못함(${e.code ?? e.message}) — 이 줄을 지적으로 남긴다`, 1) }
  const checker = readJson(path.join(dir, 'checker.json'), {})
  const lines = text.split('\n')
  const complete = lines.length - 1 // 끝 줄바꿈이 없는 마지막 줄은 아직 쓰는 중이라 세지 않는다
  let from = checker.session_id === session.session_id ? Number(checker.last_line) || 0 : 0
  const note = []
  if (checker.session_id && checker.session_id !== session.session_id) note.push(`작업 세션이 바뀜(${checker.session_id} → ${session.session_id}) — 처음부터 읽는다`)
  if (from > complete) { note.push(`기록이 ${from}줄보다 짧아짐 — 처음부터 읽는다`); from = 0 }
  const to = Math.min(complete, from + Number(arg('--limit', '400')))
  const head = `기록: ${session.transcript_path} · 세션 ${session.session_id} · ${session.host ?? ''} · 줄 ${from + 1}–${to} / ${complete}`
  if (to <= from) return say([head, ...note, '새 기록 없음'].join('\n'))
  const body = []
  for (let i = from; i < to; i++) {
    const o = readJsonLine(lines[i])
    if (!o) continue
    const at = (o.timestamp ?? '').slice(11, 16)
    for (const d of argv.includes('--raw') ? [cut(lines[i], 2000)] : digest(o)) body.push(`${i + 1} ${at} ${d}`)
  }
  say([head, ...note, ...body, to < complete ? `남음: ${complete - to}줄 — 이 점검을 \`end --line ${to}\` 로 닫고 다시 read 한다` : `끝: end --line ${to}`].join('\n'))
}

// 경과 시간 기준 점검 차례. 0 점검 · 1 기다림·겹침 · 3 멈춤·끝남.
function due() {
  const dir = wcDir()
  const every = Number(arg('--every', '40')) * 60000
  const staleMs = Number(arg('--stale', '60')) * 60000
  const status = arg('--status'), plan = arg('--plan')
  if (status && existsSync(status)) {
    const st = readHead(status)['상태']?.value ?? ''
    if (/^끝남/.test(st)) return { code: 3, text: '끝남 — status 상태가 끝남: 예약을 지우고 end --close 로 정리한다' }
    if (/^멈춤/.test(st)) return { code: 3, text: '멈춤 — status 상태가 멈춤: 이번 차례는 건너뛴다' }
  }
  const checker = readJson(path.join(dir, 'checker.json'), {})
  if (plan && existsSync(plan)) {
    const rows = readRows(plan)
    const left = rows.filter((r) => !isDone(r.state) && !/^버림/.test(r.state))
    if (rows.length && !left.length) return { code: 3, text: '끝남 — 과업 줄이 모두 끝남: 완료 검토 응답을 남겼으면 예약을 지우고 end --close 로 정리한다' }
    const checks = readWaitChecks(plan)
    const human = new Set(left.filter((r) => /^확인 필요/.test(r.state) || (/^대기/.test(r.state) && checks.get(r.id)?.kind === 'human')).map((r) => r.id))
    let grew
    for (let more = true; more;) { more = false; for (const r of left) if (!human.has(r.id) && openDeps(r, rows).length && openDeps(r, rows).every((d) => human.has(d))) { human.add(r.id); more = true } }
    if (left.length && left.every((r) => human.has(r.id))) {
      const session = readJson(path.join(dir, 'session.json'))
      try { grew = readFileSync(session.transcript_path, 'utf8').split('\n').length - 1 > (checker.session_id === session.session_id ? Number(checker.last_line) || 0 : 0) } catch { grew = false }
      if (!grew) return { code: 3, text: '멈춤 — 남은 줄이 모두 사람을 기다리고 지난 점검 뒤 대화 기록이 늘지 않음: 이번 차례는 건너뛴다' }
    }
  }
  const lock = path.join(dir, 'checker.lock')
  if (existsSync(lock)) {
    const l = readJson(lock, {})
    if (nowMs() - Date.parse(l.at ?? 0) < staleMs) return { code: 1, text: `겹침 — ${l.at} 에 시작한 점검이 아직 돈다` }
  }
  if (checker.at) {
    const left = every - (nowMs() - Date.parse(checker.at))
    if (left > 0) return { code: 1, text: `기다림 ${Math.ceil(left / 60000)}분 — 지난 점검 ${checker.at}` }
  }
  return { code: 0, text: '점검' }
}

function begin() {
  const d = due()
  if (d.code !== 0) return say(d.text, d.code)
  const dir = wcDir()
  mkdirSync(dir, { recursive: true })
  const lock = path.join(dir, 'checker.lock')
  if (existsSync(lock)) unlinkSync(lock)
  try { writeFileSync(lock, JSON.stringify({ at: iso(), pid: process.ppid }) + '\n', { flag: 'wx' }) } catch { return say('겹침 — 다른 점검이 방금 시작했다', 1) }
  say('점검 시작 ' + iso())
}

function end() {
  const dir = wcDir()
  if (argv.includes('--close')) {
    for (const f of ['checker.lock', 'checker.json']) try { unlinkSync(path.join(dir, f)) } catch {}
    return say('정리함 — checker.json·checker.lock 을 지웠다. findings.jsonl 은 작업 세션 훅이 마저 넣도록 남긴다')
  }
  const session = readJson(path.join(dir, 'session.json'), {})
  const old = readJson(path.join(dir, 'checker.json'), {})
  const line = arg('--line') !== undefined ? Number(arg('--line')) : (old.session_id === session.session_id ? old.last_line ?? 0 : 0)
  writeJson(path.join(dir, 'checker.json'), { session_id: session.session_id ?? null, last_line: line, at: iso() })
  try { unlinkSync(path.join(dir, 'checker.lock')) } catch {}
  say(`점검 끝 · 줄 ${line} 까지 읽음`)
}

function add() {
  const text = arg('--text')
  if (!text) return say('--text 가 필요하다', 2)
  const severity = arg('--severity', 'normal')
  if (!['normal', 'urgent'].includes(severity)) return say('--severity 는 normal·urgent', 2)
  const line = append({ kind: 'finding', severity, plan_rev: arg('--plan-rev') ?? null, text })
  say(line.id)
}

// 완료 검토 응답. 합격 조건마다 실측을 단다: --criterion 'A1=pass:근거'. 모두 pass 여야 통과.
function review() {
  const rev = arg('--rev')
  const criteria = all('--criterion').map((c) => { const m = c.match(/^([^=]+)=(pass|fail):\s*(.+)$/s); return m && { id: m[1].trim(), result: m[2], evidence: m[3].trim() } })
  if (!rev || !criteria.length || criteria.some((c) => !c)) return say("--rev <대상 개정> 과 --criterion '<조건 id>=pass|fail:<실측>' 하나 이상이 필요하다", 2)
  const verdict = criteria.every((c) => c.result === 'pass') ? 'pass' : 'fail'
  const text = arg('--text') ?? `완료 검토 개정 ${rev}: ${verdict === 'pass' ? '통과' : '불통과 — ' + criteria.filter((c) => c.result === 'fail').map((c) => c.id).join('·')}`
  const line = append({ kind: 'review', severity: arg('--severity', 'urgent'), plan_rev: arg('--plan-rev') ?? rev, text, review: { verdict, rev, criteria } })
  say(`${line.id} ${verdict}`)
}

// 대상 개정의 마지막 검토. 그 개정의 통과 응답만 닫는다 — 다른 개정의 통과·무응답은 미검토.
function reviews() {
  const rev = arg('--rev')
  if (!rev) return say('--rev 가 필요하다', 2)
  const list = findings(wcDir()).filter((f) => f.kind === 'review')
  const mine = list.filter((f) => String(f.review?.rev) === String(rev)).at(-1)
  if (mine) return say(`${mine.id} ${mine.review.verdict === 'pass' ? '통과' : '불통과'} · 개정 ${rev}`, mine.review.verdict === 'pass' ? 0 : 1)
  const other = list.filter((f) => f.review?.verdict === 'pass').at(-1)
  say(`미검토 · 개정 ${rev}${other ? ` — ${other.id} 는 개정 ${other.review.rev} 의 통과라 이 개정을 닫지 않는다` : ''}`, 1)
}

const commands = {
  where: () => say(wcDir()),
  read,
  due: () => { const d = due(); say(d.text, d.code) },
  begin, end, add, review, reviews,
}
if (!commands[cmd]) say('명령: where · read · due · begin · end · add · review · reviews', 2)
else commands[cmd]()
