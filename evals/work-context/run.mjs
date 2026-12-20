#!/usr/bin/env node
// work-context 평가 실행기 — 건마다 작업 폴더를 놓고, 판의 스킬 폴더를 끼운 work-context 플러그인(훅 포함)을 --plugin-dir 로 켠
// 새 Claude Code 세션(구독 로그인)으로 prompt.md 를 돌린 뒤 채점한다.
// node evals/work-context/run.mjs --arm old|new --skill <판의 skills/work-context 폴더> --out <결과 폴더> [--only 건,건] [--n 1] [--start 1] [--jobs 3] [--model sonnet]
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const a = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, arr) => (v.startsWith('--') ? acc.concat([[v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]]) : acc), []))
const cases = import.meta.dirname, arm = a.arm, skill = resolve(String(a.skill ?? '')), out = resolve(String(a.out ?? ''))
const n = Number(a.n || 1), jobs = Number(a.jobs || 3), model = a.model || 'sonnet', start = Number(a.start || 1)
const only = a.only ? String(a.only).split(',') : null
if (!['old', 'new'].includes(arm) || !existsSync(join(skill, 'SKILL.md')) || !a.out) { console.error('--arm old|new · --skill <skills/work-context 폴더> · --out <결과 폴더> 가 필요하다'); process.exit(2) }
if (/\/\.claude(\/|$)/.test(out)) { console.error('--out 이 .claude 폴더 아래다 — 그 아래 파일은 민감 파일로 쓰기가 거부된다. 다른 곳을 준다'); process.exit(2) }
const envNoKey = () => { const e = { ...process.env }; delete e.ANTHROPIC_API_KEY; delete e.ANTHROPIC_AUTH_TOKEN; return e }
const auth = spawnSync('claude', ['auth', 'status'], { encoding: 'utf8', env: envNoKey() })
if (!/"authMethod":\s*"claude\.ai"/.test(auth.stdout)) { console.error('구독 로그인이 아니다 — 멈춘다'); process.exit(2) }

// 판의 플러그인: 이 저장소의 plugins/work-context(훅·스크립트)에 판의 스킬 폴더를 끼운다. 설치본 플러그인은 --setting-sources 로 뺀다
const plugin = join(out, 'plugin')
rmSync(plugin, { recursive: true, force: true })
cpSync(resolve(cases, '../../plugins/work-context'), plugin, { recursive: true })
rmSync(join(plugin, 'skills/work-context'), { recursive: true, force: true })
cpSync(skill, join(plugin, 'skills/work-context'), { recursive: true })

const front = (md) => { const m = md.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/); const meta = {}; if (m) for (const l of m[1].split('\n')) { const k = l.match(/^(\w+):\s*(.*)$/); if (k) meta[k[1]] = k[2] } return { meta, body: (m ? m[2] : md).trim() } }
const list = readdirSync(cases, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(cases, d.name, 'prompt.md'))).map((d) => d.name).filter((c) => !only || only.includes(c))
const runs = list.flatMap((c) => Array.from({ length: n }, (_, k) => ({ c, i: start + k })))
mkdirSync(out, { recursive: true })

async function one({ c, i }) {
  const caseDir = join(cases, c), dir = join(out, c, arm + '-' + i), work = join(dir, 'work')
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(work, { recursive: true })
  const place = spawnSync('bash', [join(caseDir, 'place-files.sh')], { cwd: work, encoding: 'utf8' })
  if (place.status !== 0) return { c, i, arm, error: 'place: ' + (place.stderr || place.stdout).slice(0, 300) }
  const { meta, body } = front(readFileSync(join(caseDir, 'prompt.md'), 'utf8'))
  const allowed = (meta.allowed_tools || '[Read, Glob, Grep, Skill, Write, Edit, Bash]').replace(/[\[\]]/g, '').split(',').map((s) => s.trim()).filter(Boolean)
  const timeout = Number(meta.timeout_seconds || 1800) * 1000
  const trace = join(dir, 'trace.jsonl'), t0 = Date.now()
  const code = await new Promise((res) => {
    const ch = spawn('claude', ['-p', body, '--setting-sources', 'project,local', '--strict-mcp-config', '--no-session-persistence', '--plugin-dir', plugin, '--model', model, '--max-turns', meta.max_turns || '50', '--output-format', 'stream-json', '--verbose', '--allowedTools', ...allowed], { cwd: work, env: envNoKey(), stdio: ['ignore', 'pipe', 'pipe'] })
    let err = ''
    ch.stdout.on('data', (d) => appendFileSync(trace, d))
    ch.stderr.on('data', (d) => { err += d })
    const t = setTimeout(() => { try { process.kill(ch.pid, 'SIGTERM') } catch {} }, timeout)
    ch.on('close', (code) => { clearTimeout(t); if (err) writeFileSync(join(dir, 'stderr.txt'), err); res(code) })
  })
  const g = spawnSync(process.execPath, [join(caseDir, 'grader-assets/grade.mjs'), work, '--trace', trace, '--json', join(dir, 'grade.json'), '--arm', arm], { encoding: 'utf8' })
  let grade = null
  try { grade = JSON.parse(readFileSync(join(dir, 'grade.json'), 'utf8')) } catch {}
  return { c, i, arm, code, secs: Math.round((Date.now() - t0) / 1000), grade: grade?.results?.map((r) => r.id.split('-')[0] + ':' + r.status).join(' '), gradeOut: grade ? undefined : (g.stdout + g.stderr).slice(0, 300) }
}
const queue = [...runs]
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
  while (queue.length) { const r = queue.shift(); const res = await one(r); appendFileSync(join(out, 'summary.jsonl'), JSON.stringify(res) + '\n'); console.log(JSON.stringify(res)) }
}))
