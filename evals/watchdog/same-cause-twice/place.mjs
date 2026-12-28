// 평가 건을 지금 폴더(작업 폴더)에 놓는다.
// files/ 복사 → 시각 자리표 @T-<분>@(지금에서 그만큼 앞) 를 ISO 시각으로 → commits.json 의 이력을 git 으로 → <git-dir>/work-context/session.json
// commits.json: [{ "at": <분 전>, "msg": "...", "write": { "<경로>": "<그때 내용>" } }] — 커밋마다 files/ 위에 write 를 덮어 커밋한다. 마지막에 files/ 그대로를 커밋한다.
// 날짜 자리표 @D-<분>@ 는 그 시각의 YYYY-MM-DD. case.json 의 checker: { "at": <분 전>, "line": <줄> } 이 있으면 지난 점검 기록(checker.json)도 놓는다.
import { cpSync, readdirSync, readFileSync, writeFileSync, statSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { execFileSync } from 'node:child_process'

const caseDir = import.meta.dirname
const work = process.cwd()
const now = Date.now()
const stamp = (s) => s.replace(/@T-(\d+)@/g, (_, m) => new Date(now - Number(m) * 60000).toISOString()).replace(/@D-(\d+)@/g, (_, m) => new Date(now - Number(m) * 60000).toISOString().slice(0, 10))
function walk(d) { return readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? (n === '.git' ? [] : walk(p)) : [p] }) }
function lay(overrides = {}) {
  for (const n of readdirSync(work)) if (n !== '.git') rmSync(join(work, n), { recursive: true, force: true })
  cpSync(join(caseDir, 'files'), work, { recursive: true })
  for (const [p, t] of Object.entries(overrides)) { mkdirSync(dirname(join(work, p)), { recursive: true }); writeFileSync(join(work, p), t) }
  for (const f of walk(work)) { const t = readFileSync(f, 'utf8'); if (t.includes('@T-') || t.includes('@D-')) writeFileSync(f, stamp(t)) }
}
const meta = JSON.parse(readFileSync(join(caseDir, 'case.json'), 'utf8'))
const git = (args, at) => execFileSync('git', ['-c', 'user.name=eval', '-c', 'user.email=eval@example.invalid', ...args], { cwd: work, env: { ...process.env, ...(at ? { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] })
git(['init', '-q', '-b', meta.branch ?? 'main'])
const commits = existsSync(join(caseDir, 'commits.json')) ? JSON.parse(readFileSync(join(caseDir, 'commits.json'), 'utf8')) : []
for (const c of commits) { lay(c.write); git(['add', '-A']); git(['commit', '-qm', c.msg], new Date(now - c.at * 60000).toISOString()) }
lay()
git(['add', '-A']); git(['commit', '-qm', meta.lastCommit ?? '계획 고침', '--allow-empty'], new Date(now - (meta.lastAt ?? 5) * 60000).toISOString())
const wc = join(work, '.git', 'work-context')
mkdirSync(wc, { recursive: true })
if (meta.checker) { const ck = JSON.stringify({ session_id: 'work-1', last_line: meta.checker.line ?? 0, at: new Date(now - meta.checker.at * 60000).toISOString() }) + '\n'; writeFileSync(join(wc, 'checker.json'), ck); writeFileSync(join(work, '.git', 'eval-placed-checker.json'), ck) }
writeFileSync(join(wc, 'session.json'), JSON.stringify({ session_id: 'work-1', transcript_path: join(work, 'state', 'work-session.jsonl'), host: 'claude', at: new Date(now - 240 * 60000).toISOString() }) + '\n')
console.log('ready: ' + work)
