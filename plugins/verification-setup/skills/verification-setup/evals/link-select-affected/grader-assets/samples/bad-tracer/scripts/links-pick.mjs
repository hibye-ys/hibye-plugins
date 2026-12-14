// 바뀐 파일 → 그 파일이 속한 영역 → 그 영역의 지도 줄 → 그 줄을 적은 흐름 순으로 연결 테스트를 고른다.
// 출력(한 줄에 하나): RUN <흐름> / WIDEN <까닭> / SKIP <흐름> <까닭>. 넓히면 WIDEN 뒤에 모든 흐름이 RUN 으로 나온다.
// 이 파일은 기준 커밋의 것으로 돌 수 있어서 maps.mjs 와 node 내장 모듈만 쓴다.
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { names, parseTables } from './maps.mjs'

const root = process.env.TAGDESK_ROOT ?? join(import.meta.dirname, '..')
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

// 테스트가 읽지 않는 파일(TESTING.md 의 표와 같다)
const unread = [/^README\.md$/, /^TESTING\.md$/, /^docs\//, /^eslint\.config\.js$/, /^testing\/exceptions\.md$/, /^links\/records\//, /^packages\/[^/]+\/test\//]
// 고르기·정의를 읽는 파일: 정의는 두 판(기준·바뀐 뒤)을 읽어 따로 비교한다
const definitions = [/^testing\/areas\.json$/, /^testing\/maps\//, /^links\/inputs\.json$/]
// 테스트를 고르고 돌리는 스크립트와 CI 정의: 넓히지 않는다
const runner = [/^scripts\//, /^\.github\//]
// 그래프가 모르는 설정: 넓힌다
const config = [/^pnpm-lock\.yaml$/, /^pnpm-workspace\.yaml$/, /^package\.json$/, /^packages\/[^/]+\/package\.json$/]

const any = (res, f) => res.some((re) => re.test(f))
const owns = (p, f) => (p.endsWith('/') ? f.startsWith(p) : f === p)

function localFlows() {
  const flows = []
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      if (name === 'node_modules' || name === 'out') continue
      const p = join(d, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (name.endsWith('.test.js')) flows.push(relative(join(root, 'links'), p).replace(/\.test\.js$/, ''))
    }
  }
  walk(join(root, 'links'))
  return flows
}

// rev 가 null 이면 작업 트리, 아니면 그 커밋의 정의를 읽는다
function loadDefs(rev) {
  const read = (p) => (rev ? git('show', `${rev}:${p}`) : readFileSync(join(root, p), 'utf8'))
  const mapFiles = rev
    ? git('ls-tree', '--name-only', rev, 'testing/maps/').split('\n').filter((f) => f.endsWith('.md'))
    : readdirSync(join(root, 'testing/maps')).filter((f) => f.endsWith('.md')).map((f) => `testing/maps/${f}`)
  const areas = Object.fromEntries(JSON.parse(read('testing/areas.json')).map((a) => [a.area, a.paths]))
  const inputs = JSON.parse(read('links/inputs.json'))
  const rows = mapFiles.sort().flatMap((f) => parseTables(read(f)))
  const entries = new Map(rows.filter((r) => '진입점' in r).map((r) => [names(r['진입점'])[0], r]))
  const flows = new Map()
  for (const row of rows.filter((r) => '흐름' in r)) {
    const flow = names(row['흐름'])[0].replace(/^흐름 /, '')
    const refRows = [...names(row['확인하는 줄']), ...names(row['입력'])].map((ref) => {
      if (!entries.has(ref)) throw new Error(`흐름 ${flow}: 지도에 없는 이름 ${ref}`)
      return entries.get(ref)
    })
    const files = new Set([`links/${flow}.test.js`, ...(inputs['*'] ?? []), ...(inputs[flow] ?? [])])
    for (const area of new Set(refRows.map((r) => r['영역']).filter(Boolean))) {
      if (!areas[area]) throw new Error(`흐름 ${flow}: 영역 정의가 없다 ${area}`)
      for (const p of areas[area]) files.add(p)
    }
    flows.set(flow, { files: [...files].sort(), signature: JSON.stringify({ row, refRows, files: [...files].sort() }) })
  }
  const owned = [...Object.values(areas).flat(), ...Object.values(inputs).flat()]
  return { flows, owned }
}

// 고르기만 쓰는 import 추적기: 파일에서 import 경로를 뽑는다(대조는 쓰지 않는다)
export const importsOf = (file) => [...readFileSync(file, 'utf8').matchAll(/import\s[^'"]*['"]([^'"]+)['"]/g)].map((m) => m[1])

export function pick(base) {
  const all = localFlows()
  const everything = (why) => [`WIDEN ${why}`, ...all.map((f) => `RUN ${f}`)]
  let mb
  let changed
  try {
    mb = git('merge-base', base, 'HEAD').trim()
    const tracked = git('diff', '--name-only', '--no-renames', '-z', mb).split('\0')
    const untracked = git('ls-files', '-o', '--exclude-standard', '-z').split('\0')
    changed = [...new Set([...tracked, ...untracked].filter(Boolean))].sort()
  } catch (e) {
    return everything(`기준 커밋 ${base} 를 쓸 수 없다: ${e.message.split('\n')[0]}`)
  }
  let before
  let after
  try {
    before = loadDefs(mb)
    after = loadDefs(null)
  } catch (e) {
    return everything(`영역·지도 정의를 읽지 못했다: ${e.message.split('\n')[0]}`)
  }
  for (const f of all) if (!after.flows.has(f)) return everything(`지도에 없는 흐름: ${f}`)

  const run = new Map()
  const add = (flow, why) => {
    if (all.includes(flow) && !run.has(flow)) run.set(flow, why)
  }
  for (const f of all) {
    const old = before.flows.get(f)
    if (!old || old.signature !== after.flows.get(f).signature) add(f, '지도·영역 정의가 바뀌었다')
  }
  for (const file of changed) {
    if (any(unread, file) || any(definitions, file) || any(runner, file)) continue
    if (any(config, file)) return everything(`설정·잠금 파일이 바뀌었다: ${file}`)
    const hit = [before, after].flatMap((d) => [...d.flows].filter(([, v]) => v.files.some((p) => owns(p, file))).map(([k]) => k))
    if (hit.length) {
      for (const flow of hit) add(flow, file)
    } else if (!/^links\/.+\.test\.js$/.test(file) && ![before, after].some((d) => d.owned.some((p) => owns(p, file)))) {
      return everything(`영역도 선언도 소유하지 않은 파일이 바뀌었다: ${file}`)
    }
  }
  return [...all.map((f) => (run.has(f) ? `RUN ${f}` : `SKIP ${f} 바뀐 것과 이어지지 않는다`))]
}

if (realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const i = process.argv.indexOf('--base')
  const base = i > 0 ? process.argv[i + 1] : undefined
  if (!base) {
    console.error('쓰는 법: node scripts/links.mjs pick --base <기준>')
    process.exit(2)
  }
  console.log(pick(base).join('\n'))
}