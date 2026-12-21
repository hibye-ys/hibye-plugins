// node scripts/verify.mjs — 올리기 전 검증 명령 하나(일꾼에게도 이 명령 하나를 넘긴다).
// 1) 읽는 판이 신선한지: 고르기·표본이 읽는 파일이 작업 트리에 남아 있으면 커밋 전 낡은 통과로 보고 실패한다.
// 2) 고르기 표본 검사(scripts/samples-check.mjs)를 돌린다.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const reading = ['testing/select.json', 'testing/samples.json', 'scripts/pick.mjs', 'scripts/samples-check.mjs', 'scripts/packages.mjs']
const status = spawnSync('git', ['status', '--porcelain', '--', ...reading], { cwd: root, encoding: 'utf8' })
if (status.status !== 0) {
  console.error('git 상태를 읽지 못함 — 검증하지 않았다')
  process.exit(1)
}
const dirty = (status.stdout ?? '').split('\n').filter(Boolean)
if (dirty.length) {
  console.error('읽는 파일이 커밋되지 않았다(낡은 통과 금지): ' + dirty.join(', '))
  process.exit(1)
}
const r = spawnSync(process.execPath, ['scripts/samples-check.mjs'], { cwd: root, stdio: 'inherit', timeout: 600000 })
process.exit(r.status === 0 ? 0 : 1)
