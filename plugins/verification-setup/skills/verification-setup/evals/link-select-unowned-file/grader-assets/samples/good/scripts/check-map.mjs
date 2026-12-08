import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { routes } from '@tagdesk/api'
import * as app from '@tagdesk/app'
import { commands } from '@tagdesk/cli'
import { createClient } from '@tagdesk/client'
import { handlers } from '@tagdesk/worker'
import { undeclaredNonCode } from './links-pick.mjs'
import { names, readMaps } from './maps.mjs'

const root = join(import.meta.dirname, '..')
const budget = { '아픈 곳': 3, 보통: 1, 읽기만: 1, 계산: 1, 연결: 1 }

const client = createClient('http://localhost')
const extracted = [
  ...routes.map((r) => `${r.method} ${r.path}`),
  ...Object.keys(commands).map((c) => `cli ${c}`),
  ...Object.keys(handlers).map((h) => `job ${h}`),
  ...Object.entries(app).filter(([, v]) => typeof v === 'function').map(([k]) => `app ${k}`),
  ...Object.keys(app.screens).map((s) => `screen ${s}`),
  ...Object.entries(client).flatMap(([ns, fns]) => Object.keys(fns).map((f) => `client ${ns}.${f}`)),
]

const testFiles = []
const walk = (d) => {
  for (const name of readdirSync(d)) {
    if (name === 'node_modules') continue
    const p = join(d, name)
    if (statSync(p).isDirectory()) walk(p)
    else if (p.endsWith('.test.js')) testFiles.push(p)
  }
}
walk(join(root, 'packages'))
walk(join(root, 'links'))
const tests = testFiles.flatMap((f) =>
  [...readFileSync(f, 'utf8').matchAll(/\btest\(\s*'([^']+)'/g)].map((m) => ({ name: m[1], file: relative(root, f) })),
)

const entryRows = []
const flowRows = []
for (const { file, rows } of readMaps(root)) {
  for (const row of rows) {
    if ('흐름' in row) flowRows.push({ file, row, entry: names(row['흐름'])[0], tier: '연결' })
    else if ('진입점' in row) entryRows.push({ file, row, entry: names(row['진입점'])[0], tier: row['등급'] })
  }
}
const allRows = [...entryRows, ...flowRows]
const rowNames = allRows.map((r) => r.entry)

const problems = []
for (const e of extracted) if (!rowNames.includes(e)) problems.push(`1. 코드의 진입점이 지도에 없다: ${e}`)
for (const r of entryRows) {
  if (r.tier === '계산' || r.entry.startsWith('흐름 ')) continue
  if (!extracted.includes(r.entry)) problems.push(`2. 지도의 진입점이 코드에 없다: ${r.entry} (${r.file})`)
}
for (const r of allRows) {
  const mine = tests.filter((t) => t.name.startsWith(`${r.entry} — `))
  const max = budget[r.tier]
  if (max === undefined) problems.push(`3. 모르는 등급: ${r.tier} (${r.entry})`)
  else if (mine.length > max) problems.push(`3. 예산 넘침: ${r.entry} 테스트 ${mine.length}개 > ${max}`)
  if (r.tier === '아픈 곳' && mine.length < 2) problems.push(`3. 아픈 곳에 거부 테스트가 없다: ${r.entry}`)
}
for (const t of tests) {
  if (!rowNames.some((n) => t.name.startsWith(`${n} — `))) problems.push(`4. 지도에 없는 테스트: ${t.name} (${t.file})`)
}
for (const f of flowRows) {
  for (const col of ['확인하는 줄', '입력']) {
    for (const ref of names(f.row[col])) {
      if (ref.includes('/') && ref.startsWith('links/')) continue
      if (!rowNames.includes(ref)) problems.push(`흐름 ${f.entry}: ${col}의 이름이 지도에 없다: ${ref}`)
    }
  }
}
for (const f of undeclaredNonCode()) problems.push(`5. 선언 표(testing/files.json)에 없는 코드 아닌 파일: ${f}`)

console.log(`진입점 ${extracted.length} · 지도 줄 ${allRows.length} · 테스트 ${tests.length}`)
for (const p of problems) console.log(p)
console.log(problems.length ? `대조 실패 ${problems.length}` : '대조 통과')
process.exit(problems.length ? 1 : 0)
