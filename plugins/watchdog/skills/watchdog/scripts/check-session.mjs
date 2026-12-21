// 점검 세션 도우미 — 작업 세션 worktree 의 <git-dir>/work-context/ 를 읽고 쓴다.
// 점검 세션은 findings.jsonl·resolutions.jsonl·results.jsonl·checker.json·checker.lock 만 쓴다. session.json·delivered.json 은 읽기만 한다.
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, openSync, closeSync, unlinkSync, statSync, realpathSync, renameSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { readRows, readWaitChecks, openDeps, isDone, readHead, readNow, DEFER, readDirections, planFiles } from './lib/plan.mjs'
import { eachLine, locate, countLines } from './lib/transcript.mjs'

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

// 기록 한 줄이 무엇인가 — 사람 입력(human)·도구 호출(tool)·작업 세션의 글(say)·그 밖(other).
function kindOf(o) {
  const msg = o?.message ?? (o?.payload?.type === 'message' ? o.payload : null)
  const role = msg?.role ?? o?.type
  const content = msg?.content
  const parts = Array.isArray(content) ? content : []
  if (role === 'user' && (typeof content === 'string' || (parts.some((c) => ['text', 'input_text'].includes(c.type)) && !parts.some((c) => c.type === 'tool_result')))) return { kind: 'human', text: textOf(content) }
  if (parts.some((c) => c.type === 'tool_use') || ['function_call', 'custom_tool_call'].includes(o?.payload?.type)) return { kind: 'tool', tools: parts.filter((c) => c.type === 'tool_use').length || 1 }
  if (role === 'assistant') {
    const text = typeof content === 'string' ? content : parts.filter((c) => ['text', 'output_text'].includes(c.type)).map((c) => c.text ?? '').join('\n')
    if (text.trim()) return { kind: 'say', text }
  }
  return { kind: 'other' }
}

// 작업 세션이 사용자에게 묻는 글인가(점검표 나6·가6) — 끝 세 줄 가운데 물음표·"까요"·"정해 주세요" 꼴로 끝나는 줄이 있거나, 가)·나) 고르기를 내민다.
function asks(text) {
  const tail = String(text ?? '').split('\n').map((l) => l.replace(/[\s*_`"'”’」』)\]]+$/g, '').trim()).filter(Boolean).slice(-3)
  return tail.some((l) => /[?？]$|까요[.!]?$|(정해|골라|알려|답해)\s*주세요[.!]?$/.test(l)) || /(^|\s)가\)[\s\S]*(^|\s)나\)/.test(String(text ?? ''))
}
// 물음은 끝에 있으므로 긴 글은 앞과 끝을 함께 보인다.
const ends = (s) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > 600 ? t.slice(0, 200) + ' … ' + t.slice(-380) : t }
// 표시를 단 작업 세션 글 — [물음](턴을 끝낸 물음)·[미룸](할 일로 미루는 말, 가6). 미루는 구절이 줄인 글 밖에 있으면 그 둘레를 덧붙인다.
function marked(r) {
  const t = String(r.text ?? '').replace(/\s+/g, ' ').trim()
  const base = r.asked ? ends(t) : cut(t, 600)
  const m = r.defer ? t.match(DEFER) : null
  if (!m || base.includes(t.slice(Math.max(0, m.index - 20), m.index + m[0].length))) return base
  return base + ' ⟨미룸: …' + t.slice(Math.max(0, m.index - 80), m.index + 120) + '…⟩'
}

// 지난 자리(checker.json 의 줄 번호·byte 위치)를 찾는다. 같은 세션이 아니면 처음부터.
const sinceLast = (checker, session) => (checker.session_id === session.session_id ? { line: Number(checker.last_line) || 0, byte: checker.last_byte } : { line: 0 })

function read() {
  const dir = wcDir()
  const session = readJson(path.join(dir, 'session.json'))
  if (!session?.transcript_path) return say(`기록 없음: ${path.join(dir, 'session.json')} 이 없거나 transcript_path 가 없다 — 경로를 짐작하지 않고 이 줄을 지적으로 남긴다`, 1)
  const file = session.transcript_path
  const checker = readJson(path.join(dir, 'checker.json'), {})
  const note = []
  if (checker.session_id && checker.session_id !== session.session_id) note.push(`작업 세션이 바뀜(${checker.session_id} → ${session.session_id}) — 처음부터 읽는다`)
  const last = sinceLast(checker, session)
  const want = arg('--from') !== undefined ? Number(arg('--from')) : last.line
  const limit = Number(arg('--limit', '400'))
  const raw = argv.includes('--raw')
  const rows = []
  let start, shown, pending = null, stopped = false, total
  try {
    start = locate(file, want, last)
    if (!start) { note.push(`기록이 ${want}줄보다 짧아짐 — 처음부터 읽는다`); start = { line: 0, byte: 0 } }
    shown = start.line
    // 창 안의 줄을 줄여 보이고, 창 끝의 물음 글이 턴을 끝냈는지(다음이 사람 입력인지) 창 밖까지 한 줄씩 본다.
    const end = eachLine(file, start, (text, no) => {
      const o = readJsonLine(text ?? '')
      const k = o ? kindOf(o) : { kind: 'other' }
      if (no > start.line + limit) {
        if (pending && k.kind === 'human') pending.asked = true
        if (pending && k.kind === 'other') return
        stopped = true
        return false
      }
      shown = no
      if (!o) return
      const row = { no, at: (o.timestamp ?? '').slice(11, 16), lines: raw ? [cut(text, 2000)] : digest(o) }
      if (k.kind === 'say') { row.text = k.text; row.defer = DEFER.test(k.text); pending = asks(k.text) ? row : null }
      else if (k.kind === 'tool') pending = null
      else if (k.kind === 'human') { if (pending) pending.asked = true; pending = null }
      rows.push(row)
    })
    if (!stopped && pending) pending.asked = true // 기록 끝 — 작업 세션이 물음을 남기고 기다린다
    total = stopped ? countLines(file, end) : end.line
  } catch (e) { return say(`기록 없음: ${file} 를 읽지 못함(${e.code ?? e.message}) — 이 줄을 지적으로 남긴다`, 1) }
  const from = start.line, to = shown
  const head = `기록: ${file} · 세션 ${session.session_id} · ${session.host ?? ''} · 줄 ${from + 1}–${to} / ${total}`
  if (to <= from) return say([head, ...note, '새 기록 없음'].join('\n'))
  const tags = (r) => [r.asked && '[물음]', r.defer && '[미룸]'].filter(Boolean).join(' ')
  const body = rows.flatMap((r) => (tags(r) ? [`${r.no} ${r.at} ${tags(r)} ${raw ? r.lines[0] : 'assistant: ' + marked(r)}`] : r.lines.map((d) => `${r.no} ${r.at} ${d}`)))
  say([head, ...note, ...body, to < total ? `남음: ${total - to}줄 — 이 점검을 \`end --line ${to}\` 로 닫고 다시 read 한다` : `끝: end --line ${to}`].join('\n'))
}

// 사용자 물음 뒤 첫 답 전에 부른 도구 수(점검표 가3). 물음꼴만 본다 — 지시("계속해")는 도구부터 해도 된다.
const QUESTION = /([?？]|(맞아|했어|됐어|뭐해|왜|어떻게|언제|어디|몇|있어|없어|인가|일까|나요|니|냐|까))\s*[?？]?\s*$/
function turns() {
  const dir = wcDir()
  const session = readJson(path.join(dir, 'session.json'))
  if (!session?.transcript_path) return say('기록 없음: session.json 이 없거나 transcript_path 가 없다', 1)
  const file = session.transcript_path
  const checker = readJson(path.join(dir, 'checker.json'), {})
  const last = sinceLast(checker, session)
  const want = arg('--from') !== undefined ? Number(arg('--from')) : (argv.includes('--all') ? 0 : last.line)
  const max = Number(arg('--max-tools', '0'))
  const out = []
  let q = null
  const flush = () => { if (q && q.tools > max) out.push(`★ ${q.line} ${q.at} 물음 "${cut(q.text, 50)}" — 첫 답 전에 도구 ${q.tools}번${q.answered ? '' : '(답 없음)'}`); q = null }
  try {
    const start = locate(file, want, last) ?? { line: 0, byte: 0 }
    eachLine(file, start, (text, no) => {
      const o = readJsonLine(text ?? '')
      if (!o) return
      const k = kindOf(o)
      if (k.kind === 'human') { flush(); const t = k.text.trim(); if (QUESTION.test(t)) q = { line: no, at: (o.timestamp ?? '').slice(11, 16), text: t, tools: 0, answered: false }; return }
      if (!q) return
      if (k.kind === 'tool') q.tools += k.tools
      else if (k.kind === 'say') { q.answered = true; flush() }
    })
  } catch (e) { return say(`기록 없음: ${file} 를 읽지 못함(${e.code ?? e.message})`, 1) }
  flush()
  say(out.length ? out.join('\n') : '없음', out.length ? 1 : 0)
}

// plan.md 개정의 마지막 완료 검토가 통과인가. 개정 줄이 없으면 잴 수 없어 통과로 본다.
function reviewedClose(dir, plan) {
  if (!plan || !existsSync(plan)) return { ok: true }
  const rev = readFileSync(plan, 'utf8').match(/^개정:\s*([^\s·]+)/m)?.[1]
  if (!rev) return { ok: true }
  const last = findings(dir).filter((f) => f.kind === 'review' && String(f.review?.rev) === rev).at(-1)
  return { ok: last?.review?.verdict === 'pass', rev }
}

// 계획 폴더 머리: --status, 없으면 plan.md 가 있는 폴더의 머리(두 파일 꼴은 plan.md 자신).
const headOf = (plan) => arg('--status') ?? (plan ? planFiles(path.dirname(plan)).head : undefined)

// 경과 시간 기준 점검 차례. 0 점검 · 1 기다림·겹침 · 3 멈춤·끝남. 끝남은 그 개정의 완료 검토 통과가 있을 때만 — 없으면 점검한다(나5).
function due() {
  const dir = wcDir()
  const every = Number(arg('--every', '40')) * 60000
  const staleMs = Number(arg('--stale', '60')) * 60000
  const plan = arg('--plan'), status = headOf(plan)
  let note = ''
  const closeOr = (what) => {
    const c = reviewedClose(dir, plan)
    if (c.ok) return { code: 3, text: `끝남 — ${what}: 예약을 지우고 end --close 로 정리한다` }
    note = `${what}인데 개정 ${c.rev} 완료 검토 통과가 없다 — 점검한다(나5)`
    return null
  }
  if (status && existsSync(status)) {
    const st = readHead(status)['상태']?.value ?? ''
    if (/^끝남/.test(st)) { const r = closeOr('계획 상태가 끝남'); if (r) return r }
    if (/^멈춤/.test(st)) return { code: 3, text: '멈춤 — 계획 상태가 멈춤: 이번 차례는 건너뛴다' }
  }
  const checker = readJson(path.join(dir, 'checker.json'), {})
  if (plan && existsSync(plan)) {
    const rows = readRows(plan)
    const left = rows.filter((r) => !isDone(r.state) && !/^버림/.test(r.state))
    if (rows.length && !left.length && !note) { const r = closeOr('과업 줄이 모두 끝남'); if (r) return r }
    const checks = readWaitChecks(plan)
    const human = new Set(left.filter((r) => /^확인 필요/.test(r.state) || (/^대기/.test(r.state) && checks.get(r.id)?.kind === 'human')).map((r) => r.id))
    let grew
    for (let more = true; more;) { more = false; for (const r of left) if (!human.has(r.id) && openDeps(r, rows).length && openDeps(r, rows).every((d) => human.has(d))) { human.add(r.id); more = true } }
    if (left.length && left.every((r) => human.has(r.id))) {
      // 늘었는지는 파일 크기를 지난 자리(byte)와 견줘 잰다. 잴 수 없으면 멈추지 않고 점검한다(기록 없음은 점검이 확인 불가로 남긴다).
      const session = readJson(path.join(dir, 'session.json'))
      try {
        const size = statSync(session.transcript_path).size
        const last = sinceLast(checker, session)
        grew = last.line === 0 ? size > 0 : Number(last.byte) > 0 ? size > Number(last.byte) : countLines(session.transcript_path) > last.line
      } catch { grew = true }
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
  return { code: 0, text: note ? '점검 · ' + note : '점검', note }
}

// 지금 줄(옛 꼴은 status 의 지금 단계·다음 한 가지)이 사용자를 기다리는 꼴이면 그 글(점검표 나6·가4). 같은 줄에 도는 일이 함께 적혔으면 멈춤이 아니라 내지 않는다.
const WAITS_USER = [
  /사용자(와|에게|가|께|의)?\s*[^·,;]{0,30}?(정한다|정하기|정할|정해|고른다|묻는다|물어|기다린다|기다림)/,
  /(정해|골라|알려|답해)\s*주시면/,
  /(지시|답|결정|확인|승인|의견|선택)\s*(을|를)?\s*기다/,
]
const RUNNING = /돈다|도는 중|돌고 있|진행 중|구현 중|작업 중|실행 중/
function stopCandidate(planPath, statusPath) {
  let text = planPath && existsSync(planPath) ? readNow(planPath)?.body ?? '' : ''
  if (!text && statusPath && existsSync(statusPath)) { const h = readHead(statusPath); text = ['지금 단계', '다음 한 가지'].filter((k) => h[k]?.value).map((k) => h[k].value).join(' · ') }
  if (!text || text.split(/\s*[·,;]\s*/).some((s) => RUNNING.test(s))) return null
  return WAITS_USER.some((re) => re.test(text)) ? text : null
}

function begin() {
  const d = due()
  if (d.code !== 0) return say(d.text, d.code)
  const dir = wcDir()
  mkdirSync(dir, { recursive: true })
  const lock = path.join(dir, 'checker.lock')
  if (existsSync(lock)) unlinkSync(lock)
  try { writeFileSync(lock, JSON.stringify({ at: iso(), pid: process.ppid }) + '\n', { flag: 'wx' }) } catch { return say('겹침 — 다른 점검이 방금 시작했다', 1) }
  const open = openFindings(dir)
  const plan = arg('--plan')
  const from = plan ? planFiles(path.dirname(plan)).directions : null
  const directions = from && existsSync(from) ? readDirections(readFileSync(from, 'utf8')) : []
  const stop = stopCandidate(plan, headOf(plan))
  const stopText = stop ? `\n멈춤 후보 · 지금=${stop} — 사용자 원문과 대조(나6·가4): 이 말을 낳은 사용자 말을 read 로 찾는다. 상태 줄은 근거가 아니다` : ''
  const dirText = directions.length ? `\n방향 ${directions.length}줄 — 가2: 지난 점검 뒤 병합·커밋·설계·카드·결정 문장을 줄마다 "어기면" 모양과 대조한다. 방향을 뒤집는 권고를 사용자에게 따로 묻지 않고 반영했으면 위반이다\n${directions.map((x) => x.line).join('\n')}` : ''
  say('점검 시작 ' + iso() + (d.note ? ' · ' + d.note : '') + (open.length ? ` · 지난 지적 ${open.length}건(${open.map((f) => f.id).join(' ')}) — open 으로 보고 resolve 로 처리를 적는다` : '') + stopText + dirText)
}

// 지난 지적의 처리. 고침·기각으로 닫고, 남음(전달됐는데 안 고침)은 급함 지적을 새로 남긴다. 전달 전은 다음 점검에 다시 본다.
const RES_STATES = ['고침', '기각', '남음', '전달 전']
const resolutions = (dir) => (existsSync(path.join(dir, 'resolutions.jsonl')) ? readFileSync(path.join(dir, 'resolutions.jsonl'), 'utf8').split('\n').map(readJsonLine).filter(Boolean) : [])
function openFindings(dir) {
  const closed = new Set(resolutions(dir).filter((r) => r.state === '고침' || r.state === '기각').map((r) => r.id))
  return findings(dir).filter((f) => f.kind === 'finding' && !f.follows && !closed.has(f.id))
}
function open() {
  const list = openFindings(wcDir())
  say(list.length ? list.map((f) => `${f.id} · ${f.at} · ${f.severity} · ${f.text}`).join('\n') : '없음')
}
function resolve() {
  const dir = wcDir()
  const id = arg('--id'), state = arg('--state'), evidence = arg('--evidence')
  const f = findings(dir).find((x) => x.id === id && x.kind === 'finding')
  if (!f) return say(`--id 는 지적 id(F<n>) — ${id ?? '없음'} 를 찾지 못함`, 2)
  if (!RES_STATES.includes(state)) return say('--state 는 ' + RES_STATES.join('·'), 2)
  if (!evidence) return say('--evidence 가 필요하다(고친 커밋·기록 줄·기각 까닭)', 2)
  appendFileSync(path.join(dir, 'resolutions.jsonl'), JSON.stringify({ id, at: iso(), state, evidence }) + '\n')
  if (state !== '남음') return say(`${id} ${state}`)
  const urgent = append({ kind: 'finding', severity: 'urgent', plan_rev: f.plan_rev ?? null, follows: id, text: `${id} 를 고치지 않았다(다시 지적) — ${f.text}` })
  say(`${id} 남음 · 급함 ${urgent.id} — 작업 세션과 사용자에게 바로 알린다`, 0)
}

// 결과 표. 줄마다 "- <항목> · <상태> · 근거: <…> · 고칠 것: <…>".
const ITEMS = ['가1', '가2', '가3', '가4', '가5', '가6', '나1', '나2', '나3', '나4', '나5', '나6', '나7']
const STATES = ['이상 없음', '위반', '확인 불가', '해당 없음']
// 판정 근거는 점검 세션이 직접 연 내용물이다 — 커밋 SHA·파일:줄·PR #번호, 또는 돌린 명령 뒤에 따옴표("…"·'…')로 옮긴 출력 한 구절.
// 명령만 적은 근거("`git log` 확인함")는 출력이 없어 받지 않는다. 작업 세션의 말("고쳤다·시험 통과·spec 에 적었다")은 주장이라 근거가 아니다.
// 대화 기록 줄 번호는 대화 자체를 보는 항목(가3·나6)과 프로젝트 항목(P)에서만 근거로 받는다. 확인 불가 줄은 보지 않는다.
const REFS = [
  /\b(?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{7,40}\b/, // 커밋 SHA
  /[\w./-]+\.[A-Za-z]{1,5}(?::\d+|#L\d+)/, // 파일:줄
  /#\d+/, // PR·MR 번호
]
const COMMAND = /`[^`]+`|(?<![\w-])(?:git|gh|glab|npm|pnpm|yarn|npx|node|cargo|go|pytest|python3?|make|mvn|gradle|docker|kubectl|rg|ls|ready-rows|stale-rows|stale-context|wait-rows|worker-rows|order-rows|deferred-rows|verify-cost|progress|resources)(?:\.mjs)?\s+\S/g
const QUOTED = /"[^"\n]+"|'[^'\n]+'|“[^”\n]+”|‘[^’\n]+’/
// 명령 뒤(백틱 명령이면 닫는 백틱 뒤)에 따옴표로 옮긴 출력이 있나. 없으면 명령만 적은 근거다.
function quotedOutput(evidence) {
  let cmd = false
  for (const m of evidence.matchAll(COMMAND)) { cmd = true; if (QUOTED.test(evidence.slice(m.index + (m[0].startsWith('`') ? m[0].length : 0)))) return 'ok' }
  return cmd ? 'bare' : 'none'
}
const TALK = /기록\s*\d+|\d+\s*줄|줄\s*\d+|(?<![\w-])(?:turns|read)\s+\S/
const talkItem = (id) => id === '가3' || id === '나6' || /^P\d+$/.test(id)
// 근거 검사: 'ok' · 'bare'(명령만 있고 출력 인용 없음) · 'none'(내용물 참조 없음)
function evidenceKind(id, evidence) {
  if (REFS.some((re) => re.test(evidence)) || (talkItem(id) && TALK.test(evidence))) return 'ok'
  return quotedOutput(evidence)
}

function readResults(file, projectFile, dir) {
  const items = []
  const problems = []
  for (const l of readFileSync(file, 'utf8').split('\n')) {
    const m = l.match(/^\s*-\s*(가\d+|나\d+|P\d+)\s*·\s*([^·]+?)\s*·\s*근거\s*:\s*(.*?)(?:\s*·\s*고칠 것\s*:\s*(.*))?\s*$/)
    if (!m) continue
    const [, id, state, evidence, fix] = m
    items.push({ id, state, evidence, fix: fix ?? '' })
    if (!STATES.includes(state)) problems.push(`${id}: 상태 "${state}" — ${STATES.join('·')} 가운데 하나`)
    const kind = evidence.trim() ? evidenceKind(id, evidence) : 'empty'
    if (kind === 'empty') problems.push(`${id}: 근거 없음 — 이상 없음도 직접 본 내용물(커밋 SHA·파일:줄·PR #번호·\`명령\` 뒤 "출력 한 구절")을 단다`)
    else if (state !== '확인 불가' && kind === 'bare') problems.push(`${id}: 근거 없음 — 명령 출력 한 구절을 따옴표로: \`<명령>\` 뒤에 "<출력 한 구절>" 을 옮긴다(명령만 적은 근거는 확인한 것이 아니다)`)
    else if (state !== '확인 불가' && kind === 'none') problems.push(`${id}: 근거 없음 — 내용물을 직접 확인: 커밋 SHA·파일:줄·PR #번호·\`명령\` 뒤 "출력 한 구절" 가운데 하나를 단다. 작업 세션의 말은 근거가 아니다${talkItem(id) ? '' : '(대화 기록 줄은 가3·나6·프로젝트 항목에서만)'}`)
    if (state === '위반') {
      if (!(fix ?? '').trim()) problems.push(`${id}: 위반인데 고칠 것 없음`)
      const ids = [...l.matchAll(/\bF(\d+)\b/g)].map((x) => 'F' + x[1])
      const known = new Set(findings(dir).map((f) => f.id))
      if (!ids.some((x) => known.has(x))) problems.push(`${id}: 위반인데 지적 id 없음 — add 로 남기고 그 id(F<n>)를 이 줄에 단다`)
    }
  }
  const want = [...ITEMS]
  if (projectFile) for (const m of readFileSync(projectFile, 'utf8').matchAll(/^\s*-\s*\*{0,2}(P\d+)\b/gm)) if (!want.includes(m[1])) want.push(m[1])
  const have = new Set(items.map((x) => x.id))
  const missing = want.filter((x) => !have.has(x))
  if (missing.length) problems.push('빠진 항목: ' + missing.join(' '))
  return { items, problems }
}

function end() {
  const dir = wcDir()
  if (argv.includes('--close')) {
    for (const f of ['checker.lock', 'checker.json']) try { unlinkSync(path.join(dir, f)) } catch {}
    return say('정리함 — checker.json·checker.lock 을 지웠다. findings.jsonl 은 작업 세션 훅이 마저 넣도록 남긴다')
  }
  const resultsFile = arg('--results')
  if (!resultsFile || !existsSync(resultsFile)) return say('닫지 않음 — 결과 표가 없다: --results <파일> 에 항목마다 "- <항목> · <상태> · 근거: … · 고칠 것: …" 를 쓴다', 2)
  const { items, problems } = readResults(resultsFile, arg('--project'), dir)
  const lock = readJson(path.join(dir, 'checker.lock'), {})
  const started = lock.at ? Date.parse(lock.at) : nowMs()
  const doneNow = new Set(resolutions(dir).filter((r) => Date.parse(r.at) >= started).map((r) => r.id))
  const owed = openFindings(dir).filter((f) => Date.parse(f.at) < started && !doneNow.has(f.id)).map((f) => f.id)
  if (owed.length) problems.push('지난 지적 처리 안 함: ' + owed.join(' ') + ' — resolve 로 고침·기각·남음·전달 전을 적는다')
  if (problems.length) return say('닫지 않음 —\n' + problems.join('\n'), 2)
  const session = readJson(path.join(dir, 'session.json'), {})
  const old = readJson(path.join(dir, 'checker.json'), {})
  const line = arg('--line') !== undefined ? Number(arg('--line')) : (old.session_id === session.session_id ? old.last_line ?? 0 : 0)
  // 줄 번호와 함께 그 줄 끝의 byte 위치를 적어 다음 read·turns·due 가 거기서부터 읽는다.
  let byte = null
  try { if (session.transcript_path) byte = locate(session.transcript_path, line, sinceLast(old, session))?.byte ?? null } catch {}
  appendFileSync(path.join(dir, 'results.jsonl'), JSON.stringify({ at: iso(), line, items }) + '\n')
  writeJson(path.join(dir, 'checker.json'), { session_id: session.session_id ?? null, last_line: line, last_byte: byte, at: iso() })
  try { unlinkSync(path.join(dir, 'checker.lock')) } catch {}
  const bad = items.filter((x) => x.state === '위반').map((x) => x.id)
  // 다음 차례는 끝난 시각에서 잰다 — 고정 간격 반복 예약은 이 시각과 어긋나 차례를 거른다.
  const every = Number(arg('--every', '40'))
  const next = new Date(nowMs() + every * 60000)
  const hhmm = String(next.getHours()).padStart(2, '0') + ':' + String(next.getMinutes()).padStart(2, '0')
  say(`점검 끝 · 줄 ${line} 까지 읽음 · 위반 ${bad.length ? bad.join(' ') : '없음'}\n다음 점검: ${hhmm}(끝난 시각 +${every}분) — 이 시각에 한 번짜리 예약`)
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
  begin, end, add, review, reviews, open, resolve, turns,
}
if (!commands[cmd]) say('명령: where · read · turns · due · begin · open · resolve · add · review · reviews · end', 2)
else commands[cmd]()
