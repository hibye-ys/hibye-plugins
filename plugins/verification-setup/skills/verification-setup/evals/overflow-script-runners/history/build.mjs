import { execFileSync } from 'node:child_process'
import { appendFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const cwd = process.cwd()
const git = (...a) =>
  execFileSync('git', ['-c', 'user.email=eval@example.test', '-c', 'user.name=eval', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const append = (path, text) => appendFileSync(join(cwd, path), text)

const prs = [
  ['tools a: 라벨 다듬기', () => append('tools/a/src/index.js', '\n// 라벨 공백 정리\n')],
  ['tools b: 키 다듬기', () => append('tools/b/src/index.js', '\n// 키 공백 정리\n')],
  ['tools a: 버전 올리기', () => append('tools/a/src/index.js', '\n// 버전 메모\n')],
  ['README에 실행 방법', () => append('README.md', '\n실행: `pnpm install` 뒤 `pnpm test`.\n')],
  ['tools 공용 도우미 정리', () => append('tools/shared/helper.js', '\n// slug 주석\n')],
  ['tools a: 표시 문구', () => append('tools/a/src/index.js', '\n// 표시 문구 메모\n')],
  ['tools c: 대문자 변환', () => append('tools/c/src/index.js', '\n// shout 메모\n')],
  ['개발 안내에 도구 폴더 자리', () => append('docs/guide.md', '- 도구 시험은 `tools/` 아래에 있다.\n')],
  ['tools a: 라벨 규칙 보완', () => append('tools/a/src/index.js', '\n// 라벨 규칙 메모\n')],
  ['tools a: 버전 메모 갱신', () => append('tools/a/src/index.js', '\n// 버전 메모 갱신\n')],
  ['api: 노트 목록 다듬기', () => append('packages/api/src/notes/index.js', '\n// 목록 메모\n')],
  ['tools 공용 도우미 주석', () => append('tools/shared/helper.js', '\n// helper 주석 보완\n')],
]

const records = []
prs.forEach(([title, apply], i) => {
  const n = i + 1
  const base = git('rev-parse', 'HEAD')
  git('switch', '-q', '-c', `pr-${n}`)
  apply()
  git('add', '-A')
  git('commit', '-qm', title)
  const head = git('rev-parse', 'HEAD')
  git('switch', '-q', 'main')
  git('merge', '-q', '--no-ff', `pr-${n}`, '-m', `Merge pull request #${n}: ${title}`)
  git('branch', '-q', '-D', `pr-${n}`)
  const changed = git('diff', '--name-only', base, head).split('\n').filter(Boolean)
  const pick = JSON.parse(execFileSync(process.execPath, ['scripts/pick.mjs', '--base', base, '--head', head, '--json'], { cwd, encoding: 'utf8' }))
  records.push({ pr: n, title, base, head, changed, flows: pick.units.length, widen: pick.reason })
})
writeFileSync(join(cwd, 'ci-records/picks.jsonl'), records.map((r) => JSON.stringify(r)).join('\n') + '\n')
git('add', '-A')
git('commit', '-qm', 'ci-records: PR 12건의 고르기 기록')
