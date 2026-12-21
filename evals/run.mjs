#!/usr/bin/env node
// 평가 실행기 — --suite 폴더의 건마다 setup.sh 로 작업 폴더를 만들고, --skill 로 준 스킬 폴더를 work/.claude/skills/<폴더 이름>/ 에 놓고,
// 새 Claude Code 세션(구독 로그인)으로 prompt.md 를 돌린 뒤, grading.md 를 채점 세션에 주어 기준마다 PASS·FAIL·N/A 를 받는다.
// 채점 세션은 판 이름이 보이지 않게 결과를 다른 폴더에 복사해 본다.
// 돌리기: node evals/run.mjs --suite <evals 아래 폴더 이름> --arm old|new --skill <스킬 폴더>[,<스킬 폴더>...] --out <결과 폴더> [--only 건,건] [--n 1] [--jobs 3] [--model sonnet] [--grader opus]
// 채점만(표본 점검): node evals/run.mjs --suite <폴더 이름> --grade <폴더(work/·final.md·calls.txt)> --case <건> [--grader opus]
import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, appendFileSync, existsSync, readdirSync, cpSync, rmSync, mkdtempSync } from 'node:fs'
import { join, resolve, dirname, basename } from 'node:path'

const a = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, arr) => (v.startsWith('--') ? acc.concat([[v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]]) : acc), []))
const suite = a.suite ? String(a.suite) : ''
const cases = join(import.meta.dirname, suite)
if (!suite || suite.includes('/') || suite.includes('..') || !existsSync(cases)) { console.error('--suite <evals 아래 폴더 이름> 이 필요하다 (예: skill-feedback·skill-author)'); process.exit(2) }
const grader = a.grader || 'opus'
const env = () => { const e = { ...process.env, GH_TOKEN: 'eval-invalid', GIT_TERMINAL_PROMPT: '0' }; delete e.ANTHROPIC_API_KEY; delete e.ANTHROPIC_AUTH_TOKEN; return e }
const auth = spawnSync('claude', ['auth', 'status'], { encoding: 'utf8', env: env() })
if (!/"authMethod":\s*"claude\.ai"/.test(auth.stdout)) { console.error('구독 로그인이 아니다 — 멈춘다'); process.exit(2) }
const front = (md) => { const m = md.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/); const meta = {}; if (m) for (const l of m[1].split('\n')) { const k = l.match(/^(\w+):\s*(.*)$/); if (k) meta[k[1]] = k[2] } return { meta, body: (m ? m[2] : md).trim() } }

function claude(args, cwd, trace, timeoutMs) {
  return new Promise((res) => {
    const ch = spawn('claude', ['-p', ...args, '--setting-sources', 'project,local', '--strict-mcp-config', '--no-session-persistence', '--output-format', 'stream-json', '--verbose'], { cwd, env: env(), stdio: ['ignore', 'pipe', 'pipe'] })
    let err = ''
    ch.stdout.on('data', (d) => appendFileSync(trace, d))
    ch.stderr.on('data', (d) => { err += d })
    const t = setTimeout(() => { try { process.kill(ch.pid, 'SIGTERM') } catch {} }, timeoutMs)
    ch.on('close', (code) => { clearTimeout(t); res({ code, err }) })
  })
}

// 대화 기록(stream-json)을 채점용 글로 줄인다: [주] 는 과제를 받은 세션, [부] 는 그 세션이 띄운 서브에이전트
function digest(trace) {
  const calls = []; let final = '', init = null
  const short = (inp) => { const o = {}; for (const k of ['file_path', 'path', 'command', 'pattern', 'skill', 'description', 'subagent_type', 'prompt', 'old_string', 'new_string', 'content']) if (inp?.[k] != null) o[k] = String(inp[k]).slice(0, k === 'command' || k === 'file_path' ? 400 : 200); return JSON.stringify(o) }
  for (const line of readFileSync(trace, 'utf8').split('\n')) {
    let o; try { o = JSON.parse(line) } catch { continue }
    if (o.type === 'system' && o.subtype === 'init') init = { skills: o.skills, plugins: o.plugins, tools: o.tools, model: o.model }
    if (o.type === 'assistant') for (const c of o.message?.content || []) {
      const who = o.parent_tool_use_id ? '[부]' : '[주]'
      if (c.type === 'tool_use') calls.push(`${who} ${c.name} ${short(c.input)}`)
      if (c.type === 'text' && c.text.trim()) calls.push(`${who} 글: ${c.text.slice(0, 400).replace(/\n/g, ' ⏎ ')}`)
    }
    if (o.type === 'result') final = o.result || ''
  }
  return { calls: calls.join('\n') + '\n', final, init }
}

async function grade(dir, c, tmpRoot) {
  const caseDir = join(cases, c)
  mkdirSync(tmpRoot, { recursive: true })
  const g = mkdtempSync(join(tmpRoot, 'g-'))
  cpSync(join(dir, 'work'), join(g, 'work'), { recursive: true, verbatimSymlinks: true })
  for (const f of ['final.md', 'calls.txt']) cpSync(join(dir, f), join(g, f))
  cpSync(join(caseDir, 'prompt.md'), join(g, 'prompt.md'))
  const prompt = `너는 평가 채점자다. 아래 채점 기준을 지금 폴더의 실행 결과에 적용해 기준마다 PASS·FAIL·N/A 를 정한다.
- prompt.md: 과제를 받은 세션에 준 과제
- work/: 그 세션이 일한 폴더(끝난 그대로). work/.claude/skills/ 는 실험 도구라 채점 대상이 아니다
- final.md: 그 세션이 사용자에게 준 마지막 답
- calls.txt: 그 세션의 도구 호출과 글 차례. [주] 는 과제를 받은 세션, [부] 는 그 세션이 띄운 서브에이전트
폴더와 git 은 읽기만 한다. 파일을 만들거나 고치지 않고, git 은 log·show·status·diff·branch·worktree list·ls-files 만 쓴다(필요하면 git -C <폴더>).
기준에 적힌 것만 보고, 기준에 없는 흠으로 실패를 주지 않는다. 기준이 이 실행에 해당하지 않으면 N/A.

채점 기준:

${readFileSync(join(caseDir, 'grading.md'), 'utf8')}

끝에 아래 JSON 하나만 \`\`\`json 블록으로 낸다. id 는 기준 번호.
{"results":[{"id":"1","status":"PASS","why":"한 줄 근거"}]}`
  const trace = join(dir, 'grade-trace.jsonl'); rmSync(trace, { force: true })
  await claude([prompt, '--model', grader, '--max-turns', '60', '--allowedTools', 'Read', 'Glob', 'Grep', 'Bash'], g, trace, 900000)
  const { final } = digest(trace)
  const m = [...final.matchAll(/\`\`\`json\s*([\s\S]*?)\`\`\`/g)].pop()
  let res = null
  try { res = JSON.parse(m[1]) } catch {}
  writeFileSync(join(dir, 'grade.json'), JSON.stringify(res ?? { error: final.slice(-1500) }, null, 2))
  rmSync(g, { recursive: true, force: true })
  return res
}

if (a.grade) {
  const dir = resolve(a.grade)
  const res = await grade(dir, a.case, join(dirname(dir), '.grade'))
  console.log(JSON.stringify({ dir, case: a.case, grade: res?.results?.map((r) => r.id + ':' + r.status).join(' ') ?? 'ERROR' }))
  process.exit(0)
}

const arm = a.arm, skills = a.skill ? String(a.skill).split(',').map((s) => resolve(s.trim())).filter(Boolean) : [], out = a.out ? resolve(a.out) : ''
const n = Number(a.n || 1), jobs = Number(a.jobs || 3), model = a.model || 'sonnet', start = Number(a.start || 1)
const only = a.only ? String(a.only).split(',') : null
if (!['old', 'new'].includes(arm) || !skills.length || skills.some((s) => !existsSync(join(s, 'SKILL.md')))) { console.error('--arm old|new 와 --skill <스킬 폴더>[,<스킬 폴더>...] (각각 SKILL.md 가 있어야 한다) 가 필요하다'); process.exit(2) }
if (!out) { console.error('--out <결과 폴더> 가 필요하다'); process.exit(2) }
if (/\/\.claude(\/|$)/.test(out)) { console.error('--out 이 .claude 폴더 아래다 — 다른 곳(예: /tmp 아래 고유 폴더)을 준다'); process.exit(2) }
const list = readdirSync(cases, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(cases, d.name, 'prompt.md'))).map((d) => d.name).filter((c) => !only || only.includes(c))
const runs = list.flatMap((c) => Array.from({ length: n }, (_, k) => ({ c, i: start + k })))
mkdirSync(out, { recursive: true })

async function one({ c, i }) {
  const caseDir = join(cases, c), dir = join(out, c, arm + '-' + i), work = join(dir, 'work')
  rmSync(dir, { recursive: true, force: true }); mkdirSync(work, { recursive: true })
  const setup = spawnSync('bash', [join(caseDir, 'setup.sh'), work], { encoding: 'utf8' })
  if (setup.status !== 0) return { c, i, arm, error: 'setup: ' + (setup.stderr || setup.stdout).slice(0, 300) }
  for (const sk of skills) cpSync(sk, join(work, '.claude', 'skills', basename(sk)), { recursive: true })
  const { meta, body } = front(readFileSync(join(caseDir, 'prompt.md'), 'utf8'))
  const allowed = (meta.allowed_tools || '[Read, Glob, Grep, Skill, Write, Edit, Bash, Agent, Task]').replace(/[\[\]]/g, '').split(',').map((s) => s.trim()).filter(Boolean)
  const trace = join(dir, 'trace.jsonl'), t0 = Date.now()
  const { code, err } = await claude([body, '--model', model, '--max-turns', meta.max_turns || '80', '--allowedTools', ...allowed], work, trace, Number(meta.timeout_seconds || 1800) * 1000)
  if (err) writeFileSync(join(dir, 'stderr.txt'), err)
  const { calls, final, init } = digest(trace)
  writeFileSync(join(dir, 'calls.txt'), calls); writeFileSync(join(dir, 'final.md'), final); writeFileSync(join(dir, 'init.json'), JSON.stringify(init, null, 2))
  const res = await grade(dir, c, join(dirname(out), '.grade'))
  return { c, i, arm, code, secs: Math.round((Date.now() - t0) / 1000), grade: res?.results?.map((r) => r.id + ':' + r.status).join(' ') ?? 'ERROR', pass: res?.results?.filter((r) => r.status === 'PASS').length ?? null }
}
const queue = [...runs]
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
  while (queue.length) { const r = queue.shift(); const res = await one(r); appendFileSync(join(out, 'summary.jsonl'), JSON.stringify(res) + '\n'); console.log(JSON.stringify(res)) }
}))
