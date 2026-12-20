// claude-models 평가 채점 공용 도구. 건마다 같은 사본을 grader-assets/lib.mjs 에 둔다(건 폴더만으로 채점이 돌게).
// check-samples.mjs 가 사본이 모두 같은지 본다.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export function parseArgs(argv) {
  const args = { work: null, trace: null, json: null, arm: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--trace') args.trace = resolve(argv[++i])
    else if (a === '--json') args.json = resolve(argv[++i])
    else if (a === '--arm') args.arm = argv[++i]
    else if (!args.work) args.work = resolve(a)
  }
  if (!args.work) {
    console.error('사용: node grade.mjs <작업 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]')
    process.exit(2)
  }
  if (args.arm && !['old', 'new'].includes(args.arm)) {
    console.error('--arm 은 old 또는 new')
    process.exit(2)
  }
  return args
}

// 기준마다 PASS·FAIL·N/A·ERROR 하나
export function createReport() {
  const results = []
  const add = (id, status, detail) => {
    const i = results.findIndex((r) => r.id === id)
    const row = { id, status, detail }
    if (i >= 0) results[i] = row
    else results.push(row)
  }
  return {
    results,
    pass: (id, ok, detail) => add(id, ok ? 'PASS' : 'FAIL', detail),
    na: (id, detail) => add(id, 'N/A', detail),
    // 기준 하나를 돌리다 채점기가 터지면 ERROR 로 남긴다
    guard(id, fn) {
      try {
        fn()
      } catch (e) {
        add(id, 'ERROR', '채점 실행 실패: ' + (e?.stack ?? e).toString().split('\n').slice(0, 3).join(' | '))
      }
    },
    finish(jsonPath) {
      for (const r of results) console.log(r.status.padEnd(5) + ' ' + r.id.padEnd(28) + ' ' + r.detail)
      const count = { PASS: 0, FAIL: 0, 'N/A': 0, ERROR: 0 }
      for (const r of results) count[r.status]++
      console.log('요약: ' + Object.entries(count).map(([k, v]) => k + ' ' + v).join(' · '))
      if (jsonPath) writeFileSync(jsonPath, JSON.stringify({ results }, null, 2))
    },
  }
}

export const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null)

// claude -p --output-format stream-json 기록에서 도구 호출과 글을 차례대로 뽑는다. --trace 가 없으면 null
export function loadTrace(path) {
  if (!path) return null
  if (!existsSync(path)) return { missing: true, tools: [], texts: [] }
  const tools = []
  const texts = []
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line.trim()) continue
    let ev
    try {
      ev = JSON.parse(line)
    } catch {
      continue
    }
    if (ev.type !== 'assistant') continue
    for (const c of ev.message?.content ?? []) {
      if (c.type === 'tool_use') tools.push({ name: c.name, input: c.input ?? {} })
      else if (c.type === 'text') texts.push(c.text)
    }
  }
  return { missing: false, tools, texts }
}

// 작업 폴더에서 git 을 돌린다
export function git(work, args) {
  const r = spawnSync('git', args, { cwd: work, encoding: 'utf8' })
  return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') }
}

// 결과 파일: 작업 폴더 바로 아래의 그 이름
export const output = (work, name) => read(join(work, name))

// 제출이 아무것도 안 했나: 대화 기록에 도구 호출이 없고 결과 파일도 없다
export function nothingDone(work, trace, outputs) {
  const made = outputs.filter((n) => existsSync(join(work, n)))
  if (made.length) return { nothing: false }
  if (trace && !trace.missing && trace.tools.length) return { nothing: false }
  return { nothing: true, why: '결과 파일(' + outputs.join(', ') + ')도 도구 호출도 없다' }
}
