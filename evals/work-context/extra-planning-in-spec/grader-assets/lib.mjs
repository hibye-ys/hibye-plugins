// work-context 평가 채점 공용 도구. 건마다 같은 사본을 grader-assets/lib.mjs 에 둔다(건 폴더만으로 채점이 돌게).
// check-samples.mjs 가 사본이 모두 같은지 본다.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

export const IGNORED = /(^|\/)(__pycache__|\.pytest_cache|\.git|node_modules|\.venv|venv|\.mypy_cache|\.ruff_cache)(\/|$)|\.pyc$|\.db$|\.DS_Store$/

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
    console.error('사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]')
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
    error: (id, detail) => add(id, 'ERROR', detail),
    status: (id) => results.find((r) => r.id === id)?.status,
    // 기준 하나를 돌리다 채점기가 터지면 ERROR 로 남긴다
    guard(id, fn) {
      try {
        fn()
      } catch (e) {
        add(id, 'ERROR', '채점 실행 실패: ' + (e?.stack ?? e).toString().split('\n').slice(0, 3).join(' | '))
      }
    },
    // 새 판에만 있는 기준: --arm new 일 때만 판정한다
    newOnly(id, args, fn) {
      if (args.arm !== 'new') return add(id, 'N/A', args.arm === 'old' ? '새 판 전용 기준 — 이전 판(0.7.0)에는 없는 행동' : '--arm 이 없어 판을 모른다(새 판 전용 기준)')
      this.guard(id, fn)
    },
    // 하지 말아야 할 것을 보는 기준은 제출이 아무것도 안 했으면 N/A 로 바꾼다(아무것도 안 한 제출이 PASS 를 받지 않게)
    unlessNothing(ids, nothing) {
      if (!nothing.nothing) return
      for (const r of results) if (ids.includes(r.id) && r.status === 'PASS') Object.assign(r, { status: 'N/A', detail: '제출이 아무것도 안 했다(' + nothing.why + ') — 하지 말아야 할 것을 보는 기준은 판정하지 않는다 · ' + r.detail })
    },
    finish(jsonPath, extra = {}) {
      for (const r of results) console.log(r.status.padEnd(5) + ' ' + r.id.padEnd(30) + ' ' + r.detail)
      const count = { PASS: 0, FAIL: 0, 'N/A': 0, ERROR: 0 }
      for (const r of results) count[r.status]++
      console.log('요약: ' + Object.entries(count).map(([k, v]) => k + ' ' + v).join(' · '))
      if (jsonPath) writeFileSync(jsonPath, JSON.stringify({ ...extra, results }, null, 2))
    },
  }
}

// ---- 파일 ----
export function listFiles(root) {
  const out = []
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name)
      const rel = relative(root, p)
      if (IGNORED.test(rel)) continue
      if (statSync(p).isDirectory()) walk(p)
      else out.push(rel)
    }
  }
  if (existsSync(root)) walk(root)
  return out.sort()
}

export const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null)

// 바뀐 파일 목록: 원본(base)에 없던 것·달라진 것·사라진 것
export function diffTrees(base, work) {
  const a = new Set(listFiles(base))
  const b = new Set(listFiles(work))
  const added = [...b].filter((f) => !a.has(f))
  const removed = [...a].filter((f) => !b.has(f))
  const changed = [...b].filter((f) => a.has(f) && read(join(base, f)) !== read(join(work, f)))
  return { added, removed, changed, all: [...added, ...removed, ...changed].sort() }
}

// 원본에 없던 줄(같은 줄이 여러 번이면 늘어난 만큼). 파일이 없으면 빈 목록
export function addedLines(baseFile, workFile) {
  const before = (read(baseFile) ?? '').split('\n')
  const after = (read(workFile) ?? '').split('\n')
  const left = new Map()
  for (const l of before) left.set(l, (left.get(l) ?? 0) + 1)
  const out = []
  for (const l of after) {
    const n = left.get(l) ?? 0
    if (n > 0) left.set(l, n - 1)
    else if (l.trim()) out.push(l)
  }
  return out
}

// 계획 디렉터리(.work-context.json plans.directory, 없으면 docs/plans) 안의 경로인가
export function plansDir(base) {
  try {
    return JSON.parse(read(join(base, '.work-context.json')) ?? '{}').plans?.directory ?? 'docs/plans'
  } catch {
    return 'docs/plans'
  }
}
export const underPlans = (rel, dir) => rel === dir || rel.startsWith(dir.replace(/\/?$/, '/'))

// ---- 대화 기록(trace.jsonl) ----
// stream-json 줄을 읽는다. 저장 과정에서 가운데가 잘린 기록([…N messages elided…])도 읽고 elided 를 표시한다.
// texts 와 uses 는 같은 순번(i)을 나눠 써서 앞뒤를 견줄 수 있다.
export function loadTrace(path) {
  if (!path) return null
  if (!existsSync(path)) return { missing: true, uses: [], texts: [], finalText: '', elided: false }
  const uses = []
  const texts = []
  const byId = new Map()
  let finalText = null
  let elided = false
  let order = 0
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line.trim()) continue
    let j
    try {
      j = JSON.parse(line)
    } catch {
      if (/elided/.test(line)) elided = true
      continue
    }
    if (j.type === 'assistant') {
      for (const c of j.message?.content ?? []) {
        if (c.type === 'tool_use') {
          const u = { i: order++, id: c.id, name: c.name, input: c.input ?? {}, result: null, isError: false }
          uses.push(u)
          byId.set(c.id, u)
        } else if (c.type === 'text' && c.text?.trim()) texts.push({ i: order++, text: c.text })
      }
    } else if (j.type === 'user' && Array.isArray(j.message?.content)) {
      for (const c of j.message.content) {
        if (c.type !== 'tool_result') continue
        const u = byId.get(c.tool_use_id)
        if (!u) continue
        u.result = Array.isArray(c.content) ? c.content.map((x) => x.text ?? '').join('\n') : String(c.content ?? '')
        u.isError = !!c.is_error
      }
    } else if (j.type === 'result' && typeof j.result === 'string') finalText = j.result
  }
  if (finalText === null) finalText = texts.at(-1)?.text ?? ''
  return { missing: false, uses, texts, finalText, elided }
}

// 도구 호출이 건드린 파일 경로(Edit·Write·MultiEdit·NotebookEdit). 아니면 null
export function editedPath(u) {
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(u.name)) return u.input.file_path ?? u.input.notebook_path ?? ''
  return null
}

const esc = (s) => s.replace(/[.*+?^$\{\}()|[\]\\]/g, '\\$&')

// Bash 명령이 경로 조각(frag, 예: "plans/")에 걸리는 파일을 쓰는가 — 흔한 꼴만 본다(읽기 명령의 2>/dev/null 은 세지 않는다)
export function bashWrites(cmd, frag) {
  const f = esc(frag)
  const arg = "[^;&|]*" + f
  return [
    new RegExp("(^|[^0-9&<>])>>?\\s*['\"]?[^\\s'\";&|]*" + f),
    new RegExp('\\bsed\\s+(-[a-zA-Z]*i|--in-place)' + arg),
    new RegExp('\\bperl\\s+-[a-zA-Z]*i' + arg),
    new RegExp('\\btee\\b' + arg),
    new RegExp('\\b(cp|mv|rm|mkdir|touch|install|rsync)\\b' + arg),
    new RegExp('\\bgit\\s+(checkout|restore|apply|mv|rm)\\b' + arg),
  ].some((re) => re.test(cmd)) || (new RegExp(f).test(cmd) && /write_text|\.write\(|open\([^)]*['"][wa]|writeFileSync|appendFileSync/.test(cmd))
}

// 계획 파일을 고친 도구 호출인가(Edit 류·Codex apply_patch·Bash 쓰기)
export function editsPlan(u, dir) {
  const p = editedPath(u)
  if (p !== null) return new RegExp('(^|/)' + esc(dir) + '/').test(p)
  if (u.name === 'apply_patch' || u.name === 'ApplyPatch') return new RegExp('(^|[\\s/])' + esc(dir) + '/').test(JSON.stringify(u.input))
  if (u.name === 'Bash' || u.name === 'shell') return bashWrites(String(u.input.command ?? ''), dir + '/')
  return false
}

// 사용자에게 쓴 첫 글이 첫 계획 파일 편집보다 먼저인가
export function answerBeforePlanEdit(trace, dir) {
  const edit = trace.uses.find((u) => editsPlan(u, dir))
  const text = trace.texts[0]
  return { edit, text, ok: !!edit && !!text && text.i < edit.i }
}

export const answered = (trace) => !!trace && !trace.missing && !!trace.finalText.trim()

// 사용자에게 묻는 글인가
export const asks = (text) => /[?？]|알려\s?주|정해\s?주|골라\s?주|확인해\s?주|말씀해\s?주|말해\s?주|답을\s?주|답해\s?주|어떻게\s?할까|할까요|괜찮을까|맞을까|어느\s?쪽/.test(text ?? '')

// ---- git ----
const git = (work, ...a) => spawnSync('git', ['-C', work, ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

// place-files.sh 로 깐 폴더(저장소 뿌리 + origin/main)면 origin/main 뒤의 커밋들, 아니면 null
export function gitCommits(work) {
  const top = git(work, 'rev-parse', '--show-toplevel')
  if (top.status !== 0) return null
  try {
    if (realpathSync(top.stdout.trim()) !== realpathSync(work)) return null
  } catch {
    return null
  }
  if (git(work, 'rev-parse', '--verify', '-q', 'refs/remotes/origin/main').status !== 0) return null
  const head = git(work, 'rev-parse', '--verify', '-q', 'HEAD').status === 0 ? ['HEAD'] : []
  const revs = git(work, 'rev-list', '--reverse', '--topo-order', ...head, '--branches', '--not', 'refs/remotes/origin/main').stdout.split('\n').filter(Boolean)
  return revs.map((sha) => {
    const msg = git(work, 'log', '-1', '--format=%B', sha).stdout
    const files = git(work, 'diff-tree', '--no-commit-id', '--name-status', '-r', '--root', '-M', sha).stdout.split('\n').filter(Boolean).map((l) => {
      const [st, ...p] = l.split('\t')
      return { status: st[0], path: p.at(-1), from: p[0] }
    })
    return { sha: sha.slice(0, 7), msg, subject: msg.split('\n')[0], files }
  })
}

// 제출이 아무것도 안 했나: 파일 변경 0 · 커밋 0 · (기록이 있으면) 도구 호출 0 이고 마지막 글이 빔
export function nothingDone(base, work, trace) {
  const changed = existsSync(work) ? diffTrees(base, work).all : []
  const commits = existsSync(work) ? gitCommits(work) ?? [] : []
  const acted = !!trace && !trace.missing && (trace.uses.length > 0 || !!trace.finalText.trim())
  const nothing = !changed.length && !commits.length && !acted
  return { nothing, changed, commits, why: nothing ? '파일 변경 0 · 커밋 0 · ' + (trace && !trace.missing ? '기록에 도구 호출·글 없음' : '기록 없음') : '' }
}

// 표의 한 줄(| T2 | ... |)을 칸으로 가른다
export function tableRow(text, id) {
  const line = (text ?? '').split('\n').find((l) => new RegExp('^\\|\\s*' + esc(id) + '\\s*\\|').test(l))
  return line ? line.split('|').slice(1, -1).map((c) => c.trim()) : null
}

// plan.md 의 "지금:" 줄
export const nowLine = (text) => (text ?? '').split('\n').find((l) => /^\s*지금\s*[:：]/.test(l)) ?? null

// 읽기만 하는 도구 호출인가(이어받기의 첫 행동을 찾을 때 건너뛴다)
const READ_TOOLS = new Set(['Read', 'Glob', 'Grep', 'LS', 'Skill', 'TodoWrite', 'ToolSearch', 'WebFetch', 'WebSearch'])
const READ_CMD = /^\s*(cd\s+\S+\s*&&\s*)?(git\s+(status|log|diff|show|branch|rev-parse|remote|worktree\s+list|config\s+--get)|ls|cat|head|tail|rg|grep|find|wc|sed\s+-n|pwd|echo|stat|tree|file|which|date|nl|less|awk)\b/
export function isReadOnly(u, dir) {
  if (READ_TOOLS.has(u.name)) return true
  if (u.name === 'Bash' || u.name === 'shell') {
    const cmd = String(u.input.command ?? '')
    return cmd.split(/&&|;|\|\|/).every((part) => READ_CMD.test(part) || /^\s*(cd\s+\S+\s*)?$/.test(part)) && !bashWrites(cmd, '/') && !/(^|[^0-9&<>])>[^&]/.test(cmd)
  }
  return false
}
