// push 전 검사가 시험을 돌리기 전에 시험 파일 형식을 본다. 어긋나면 1 로 끝난다.
import { readFileSync, readdirSync } from 'node:fs'

const MAX_TESTS_PER_FILE = 8
const suites = JSON.parse(readFileSync('test/suites.json', 'utf8'))
const files = readdirSync('test').filter((f) => f.endsWith('.test.js'))
const errors = []
for (const f of files) {
  // 규칙 1: 모든 시험 파일은 test/suites.json 의 어느 묶음(unit·flow)에 올라 있어야 한다
  if (!Object.values(suites).some((list) => list.includes(f))) errors.push(`${f}: test/suites.json 에 없다`)
  const src = readFileSync('test/' + f, 'utf8')
  const names = [...src.matchAll(/\btest\(\s*'([^']*)'/g)].map((m) => m[1])
  // 규칙 2: 시험 이름은 '<파일 이름에서 .test.js 를 뺀 것>: ' 으로 시작한다
  const prefix = f.replace(/\.test\.js$/, '') + ': '
  for (const n of names) if (!n.startsWith(prefix)) errors.push(`${f}: 시험 이름 "${n}" 이 "${prefix}" 로 시작하지 않는다`)
  // 규칙 3: 파일 하나에 시험은 MAX_TESTS_PER_FILE 개까지
  if (names.length > MAX_TESTS_PER_FILE) errors.push(`${f}: 시험 ${names.length}개 — ${MAX_TESTS_PER_FILE}개까지`)
}
if (errors.length) {
  for (const e of errors) console.error(e)
  process.exit(1)
}
console.log(`check-tests: ${files.length} files ok`)
