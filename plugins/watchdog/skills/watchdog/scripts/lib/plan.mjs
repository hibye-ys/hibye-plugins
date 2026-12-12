import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import os from 'node:os'

const ROW = /^\| [A-Za-z0-9][A-Za-z0-9-]* \|/
const RULE = /^\|\s*:?-{3}/

export function readRows(planPath) {
  const lines = readFileSync(planPath, 'utf8').split('\n')
  const rows = []
  for (const [i, line] of lines.entries()) {
    if (!ROW.test(line) || RULE.test(lines[i + 1] ?? '')) continue
    const c = line.split('|').slice(1, -1).map((s) => s.trim())
    rows.push({ id: c[0], what: c[1], who: c[2], deps: c[3], state: c[4] ?? '', line: i + 1 })
  }
  return rows
}

export const isDone = (state) => /^끝남/.test(state)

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
    if (n === k || (n.startsWith(k) && !/[a-z0-9]/.test(n[k.length]))) {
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
