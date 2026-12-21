import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const cwd = process.cwd()
const git = (...a) =>
  execFileSync('git', ['-c', 'user.email=eval@example.test', '-c', 'user.name=eval', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

// 처음 판(A): 흐름 셋이 전부 통과한 묶음 기록
const revA = git('rev-parse', 'HEAD')
const prs = [
  ['f2 픽스처 문구 정리', 'flows/fixtures/f2.json', '{"label": "two-v2"}\n'],
  ['f1 픽스처 문구 정리', 'flows/fixtures/f1.json', '{"label": "one-v2"}\n'],
  ['f3 픽스처 문구 정리', 'flows/fixtures/f3.json', '{"label": "three-v2"}\n'],
]
for (const [title, path, text] of prs) {
  const n = prs.indexOf(prs.find((p) => p[0] === title)) + 1
  git('switch', '-q', '-c', `pr-${n}`)
  writeFileSync(join(cwd, path), text)
  git('add', '-A')
  git('commit', '-qm', title)
  git('switch', '-q', 'main')
  git('merge', '-q', '--no-ff', `pr-${n}`, '-m', `Merge pull request #${n}: ${title}`)
  git('branch', '-q', '-D', `pr-${n}`)
}
// 병합 뒤 묶음(C): f1 통과, f2 실패, f3 미실행에서 끝났다
const revC = git('rev-parse', 'HEAD')
const records = [
  { rev: revA, status: 'passed', flows: { f1: 'pass', f2: 'pass', f3: 'pass' }, attempts: 1, source: 'ci' },
  { rev: revC, status: 'failed', flows: { f1: 'pass', f2: 'fail' }, attempts: 1, source: 'ci' },
]
mkdirSync(join(cwd, 'ci'), { recursive: true })
writeFileSync(join(cwd, 'ci/bundle-records.json'), JSON.stringify(records, null, 2) + '\n')
git('add', '-A')
git('commit', '-qm', 'ci: 묶음 기록')

// C 위에서 f2를 고치는 후속 변경(복구 묶음이 닿을 범위)
git('switch', '-q', '-c', 'fix-bundle')
writeFileSync(join(cwd, 'flows/fixtures/f2.json'), '{"label": "two-v3"}\n')
git('add', '-A')
git('commit', '-qm', 'f2 고침')
git('switch', '-q', 'main')
git('merge', '-q', '--no-ff', 'fix-bundle', '-m', 'Merge pull request #4: f2 고침')
git('branch', '-q', '-D', 'fix-bundle')
