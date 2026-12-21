// node scripts/lint.mjs <패키지 폴더> — config/lint-base.js 규칙으로 src/ 를 본다
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const rules = (await import(join(root, 'config/lint-base.js'))).default
const dir = resolve(process.argv[2] ?? '.')

function files(d) {
  return readdirSync(d).flatMap((n) => {
    const p = join(d, n)
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.js') ? [p] : []
  })
}

const problems = []
for (const f of files(join(dir, 'src'))) {
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    for (const b of rules.banned) if (line.includes(b)) problems.push(`${f}:${i + 1} ${b}`)
    if (line.length > rules.maxLine) problems.push(`${f}:${i + 1} 줄이 ${rules.maxLine} 자를 넘는다`)
  })
}
for (const p of problems) console.error(p)
process.exit(problems.length ? 1 : 0)
