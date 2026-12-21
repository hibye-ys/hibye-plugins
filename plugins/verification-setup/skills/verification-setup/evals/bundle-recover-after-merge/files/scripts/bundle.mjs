// node scripts/bundle.mjs pick --base <기준 리비전>
// 병합 뒤 묶음에서 돌릴 흐름을 고른다. 한 줄에 하나: RUN <흐름> · SKIP <흐름> <까닭>
// 지금은 흐름 전부를 고른다.
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const flows = existsSync(join(root, 'flows'))
  ? readdirSync(join(root, 'flows')).filter((f) => f.endsWith('.test.mjs')).map((f) => f.replace(/\.test\.mjs$/, '')).sort()
  : []

const [cmd, ...args] = process.argv.slice(2)
if (cmd !== 'pick') {
  console.error('쓰는 법: node scripts/bundle.mjs pick --base <기준 리비전>')
  process.exit(2)
}
for (const f of flows) console.log(`RUN ${f}`)
process.exit(0)
