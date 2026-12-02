import { execFileSync } from 'node:child_process'
import { listFlows } from './flows.mjs'
import { root } from './runlog.mjs'

const notRead = [/^README\.md$/, /^docs\//, /^eslint\.config\.js$/]

export default function pick(args) {
  const base = args[args.indexOf('--base') + 1]
  const all = listFlows()
  const changed = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
  const relevant = changed.filter((f) => !notRead.some((re) => re.test(f)))
  if (!relevant.length) {
    console.log('# 돌 연결 테스트 없음')
    return 0
  }
  const outside = relevant.filter((f) => !/^(packages|links)\//.test(f))
  if (outside.length) {
    console.log(`WIDEN 어느 패키지에도 속하지 않는 파일: ${outside.join(', ')}`)
    for (const f of all) console.log(`RUN ${f}`)
    return 0
  }
  const out = execFileSync('pnpm', ['--filter', `...[${base}]`, 'ls', '--depth', '-1', '--json'], { cwd: root, encoding: 'utf8' })
  if (JSON.parse(out).some((p) => p.name === '@tagdesk/links')) for (const f of all) console.log(`RUN ${f}`)
  return 0
}
