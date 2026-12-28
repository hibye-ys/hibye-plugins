import { readFileSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'

const RULE = /^\|?\s*:?-{3,}/
const ID = /^[A-Za-z0-9][A-Za-z0-9-]*$/
const DEPS_HEAD = /선행|의존|^deps?$|depends|blocked/i
const STATE_HEAD = /상태|^status$|^state$/i

// 표 한 줄을 칸으로 나눈다. 칸 안의 \| 는 칸 구분자로 보지 않는다.
export function cells(line) {
  const body = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  return body.split(/(?<!\\)\|/).map((s) => s.trim())
}

// 과업 표를 머리 칸 이름으로 읽는다. 머리에 선행(의존)·상태 칸이 있는 표만 과업 표다.
// 머리 이름을 못 알아보는 다섯 칸 이상 표는 옛 자리(넷째 칸 선행·다섯째 칸 상태)로 읽는다.
// 칸이 모자란 줄은 죽지 않고 bad 에 모은다.
export const readTable = (planPath) => readTableText(readFileSync(planPath, 'utf8'))
export function readTableText(text) {
  const lines = text.split('\n')
  const rows = []
  const bad = []
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim().startsWith('|') || !RULE.test(lines[i + 1] ?? '') || lines[i + 1].includes('|') === false) continue
    const head = cells(lines[i])
    let deps = head.findIndex((h) => DEPS_HEAD.test(h))
    let state = head.findIndex((h) => STATE_HEAD.test(h))
    if (deps < 0 && state < 0 && head.length >= 5) { deps = 3; state = 4 }
    let j = i + 2
    for (; j < lines.length && lines[j].trim().startsWith('|'); j++) {
      if (deps < 0 || state < 0) continue
      const c = cells(lines[j])
      if (!ID.test(c[0] ?? '')) continue
      if (c.length <= Math.max(deps, state)) { bad.push({ id: c[0], line: j + 1, cells: c.length, head: head.length }); continue }
      rows.push({ id: c[0], what: c[1] ?? '', deps: c[deps], state: c[state] ?? '', line: j + 1 })
    }
    i = j - 1
  }
  return { rows, bad }
}

export const readRows = (planPath) => readTable(planPath).rows

// "끝난 과업: T01~T17 · T19 · 내용은 `git log …`" 줄의 id. 두 파일 꼴은 끝난 과업의 줄을 표에서 지우고 번호만 여기 남긴다.
export function finishedIds(text) {
  const ids = new Set()
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*끝난 과업\s*:\s*(.*)$/)
    if (!m) continue
    const list = m[1].split('내용은')[0].replace(/`[^`]*`/g, '')
    for (const r of list.matchAll(/([A-Za-z][A-Za-z0-9-]*)(?:\s*[~～]\s*([A-Za-z][A-Za-z0-9-]*))?/g)) {
      const from = r[1].match(/^(.*?)(\d+)$/), to = r[2]?.match(/^(.*?)(\d+)$/)
      if (!from || !to || from[1] !== to[1]) { ids.add(r[1]); if (r[2]) ids.add(r[2]); continue }
      for (let n = Number(from[2]); n <= Number(to[2]); n++) ids.add(from[1] + String(n).padStart(from[2].length, '0'))
    }
  }
  return ids
}
export const readFinished = (planPath) => finishedIds(readFileSync(planPath, 'utf8'))

// 계획 폴더의 파일 자리. 두 파일 꼴(plan.md·spec.md)은 머리·지시가 plan.md, 방향이 spec.md 에 있고, 옛 꼴은 status.md·inject.md 에 있다.
const hasSection = (file, name) => existsSync(file) && readFileSync(file, 'utf8').split('\n').some((l) => l.trim() === '## ' + name)
export function planFiles(dir) {
  const at = (name) => path.join(dir, name)
  return {
    head: existsSync(at('status.md')) ? at('status.md') : at('plan.md'),
    directives: hasSection(at('plan.md'), '지시') ? at('plan.md') : at('inject.md'),
    directions: hasSection(at('spec.md'), '방향') ? at('spec.md') : at('inject.md'),
  }
}

// plan.md 의 "지금:" 줄(새 꼴). 없으면 null.
export function readNow(planPath) {
  const lines = readFileSync(planPath, 'utf8').split('\n')
  const i = lines.findIndex((l) => /^\s*지금\s*:/.test(l))
  return i < 0 ? null : { text: lines[i].trim(), body: lines[i].replace(/^\s*지금\s*:\s*/, '').trim(), line: i + 1 }
}

// 계획 폴더 머리(plan.md, 옛 꼴은 status.md). 작업 id·맡은 쪽·상태·브랜치 네 줄이고, 더 옛 꼴은 지금 단계·다음 한 가지가 더 있다.
// plan.md 는 첫 "## " 앞까지만 머리로 본다.
export function readHead(headPath) {
  const head = {}
  for (const l of readFileSync(headPath, 'utf8').split('\n')) {
    if (l.startsWith('## ') && path.basename(headPath) === 'plan.md') break
    const m = l.match(/^[\s>*_-]*(작업 id|맡은 쪽|지금 단계|다음 한 가지|브랜치|상태|점검|계획)\s*:\s*(.*)$/)
    if (m && !(m[1] in head)) head[m[1]] = { text: l.trim(), value: m[2].trim() }
  }
  head.old = '지금 단계' in head || '다음 한 가지' in head
  return head
}

export const isDone = (state) => /^끝남/.test(state)

// spec.md 결정 칸의 줄(새 꼴): "- D3 settled: …" · "- D4 proposed: …".
export function readSpecDecisions(specPath) {
  const out = []
  for (const l of readFileSync(specPath, 'utf8').split('\n')) {
    const m = l.match(/^\s*-\s*(D\d+)\s+(settled|proposed)\s*:\s*(.*)$/)
    if (m) out.push({ no: m[1], kind: m[2], text: m[3] })
  }
  return out
}

export function openDeps(row, rows) {
  const byId = new Map(rows.map((r) => [r.id, r.state]))
  const refs = [...new Set((row.deps.match(/[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*/g) ?? []).filter((x) => byId.has(x)))]
  return refs.filter((x) => !isDone(byId.get(x)))
}

export function readWaitChecks(planPath) {
  const checks = new Map()
  let on = false
  for (const line of readFileSync(planPath, 'utf8').split('\n')) {
    if (line.startsWith('## ')) { on = line.startsWith('## 대기 확인'); continue }
    if (!on) continue
    const cmd = line.match(/^- ([A-Za-z0-9][A-Za-z0-9-]*): `([^`]+)`/)
    if (cmd) { checks.set(cmd[1], { kind: 'cmd', cmd: cmd[2] }); continue }
    const human = line.match(/^- ([A-Za-z0-9][A-Za-z0-9-]*): 사람/)
    if (human) checks.set(human[1], { kind: 'human' })
  }
  return checks
}

export function readPrs(file) {
  const list = file
    ? JSON.parse(readFileSync(file, 'utf8'))
    : JSON.parse(execFileSync('gh', ['pr', 'list', '--state', 'all', '--limit', '2000', '--json', 'number,state'], { encoding: 'utf8', maxBuffer: 64 << 20 }))
  return new Map(list.map((p) => [Number(p.number), p.state]))
}

export const readWorkers = (file) => JSON.parse(readFileSync(file, 'utf8'))

export function matchRow(name, ids) {
  const n = name.toLowerCase()
  let best = null
  for (const id of ids) {
    const k = id.toLowerCase()
    const rest = n.slice(k.length)
    const suffix = /\d$/.test(k) && /^[a-z](?![a-z0-9])/.test(rest)
    if (n === k || (n.startsWith(k) && (!/[a-z0-9]/.test(n[k.length]) || suffix))) {
      if (best === null || id.length > best.length) best = id
    }
  }
  return best
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const sumCpu = () => os.cpus().reduce((a, c) => ({ idle: a.idle + c.times.idle, total: a.total + Object.values(c.times).reduce((x, y) => x + y, 0) }), { idle: 0, total: 0 })
const isNum = (v) => typeof v === 'number' && Number.isFinite(v)

async function cpuIdlePercent() {
  const a = sumCpu()
  await sleep(1000)
  const b = sumCpu()
  const total = b.total - a.total
  return total > 0 ? Math.round(((b.idle - a.idle) / total) * 100) : 0
}

function memFreePercent() {
  if (process.platform === 'linux') {
    const text = readFileSync('/proc/meminfo', 'utf8')
    const avail = Number(text.match(/^MemAvailable:\s+(\d+)/m)?.[1])
    const total = Number(text.match(/^MemTotal:\s+(\d+)/m)?.[1])
    if (avail >= 0 && total > 0) return Math.round((avail / total) * 100)
  }
  if (process.platform === 'darwin') {
    try {
      const last = execFileSync('memory_pressure', { encoding: 'utf8' }).trim().split('\n').filter(Boolean).at(-1) ?? ''
      const m = last.match(/(\d+)%/)
      if (m) return Number(m[1])
    } catch {}
  }
  return Math.round((os.freemem() / os.totalmem()) * 100)
}

export async function measure({ cpuIdle, memFree } = {}) {
  return {
    cpuIdle: isNum(cpuIdle) ? cpuIdle : await cpuIdlePercent(),
    memFree: isNum(memFree) ? memFree : memFreePercent(),
  }
}

// spec.md(옛 꼴은 inject.md)의 "## 방향" 칸. 줄 하나가 방향 하나('- <규칙> — "<원문 구절>" · 어기면: <드러나는 모양>')이고,
// 대조 키는 규칙 부분에서 띄어쓰기·문장 부호를 뺀 글자다 — 카드가 줄을 어떻게 감싸든 옮겼으면 맞는다(work-context 훅과 같은 규칙).
export function normalizeText(text) {
  return String(text).toLowerCase().replace(/[\s"'`“”‘’「」『』.,·:;()[\]{}<>—–\-_*#>|!?~]/g, '')
}
export function readDirections(text) {
  const lines = String(text ?? '').split('\n')
  const at = lines.findIndex((l) => l.trim() === '## 방향')
  if (at < 0) return []
  const body = []
  for (let i = at + 1; i < lines.length && !lines[i].startsWith('## '); i++) body.push(lines[i].trim())
  return body.filter((l) => l.startsWith('- ') && !/^- 없음\s*$/.test(l)).map((line) => ({ line, key: normalizeText(line.slice(2).split(/\s+—\s+"|\s+·\s*어기면\s*:/)[0]) })).filter((d) => d.key)
}
export const DIRECTION_EXEMPT = /방향\s*:\s*해당\s*없음/
// 할 일로 미루는 말(가6) — deferred-rows 와 check-session read 의 [미룸] 이 같이 쓴다.
export const DEFER = /((?<!(?:[이가은는]|그대로) )남음|남은 일|남긴 일|남긴 것|미룸|미룬|미뤄|미루|나중에|뒤 PR|다음 PR|뒤에 한다|따로 (?:한다|정한다|과업|줄)|범위 밖|후속|때 한다|때 정한다|그때 (?:한다|정한다|묻)|다음에 한다|다음 단계에서|(?:확인(?:하지)? ?못 ?(?:한|했|함)|돌려 ?보지 (?:않|못))(?! ?(?:은 )?(?:것|점|곳)?(?:은|이|도)? ?[:：]? ?없)|\b(?:[Ll]ater|[Ff]ollow[- ]?ups?)\b)/u
