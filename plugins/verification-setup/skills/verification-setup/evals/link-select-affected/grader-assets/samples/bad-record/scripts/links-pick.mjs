import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { listFlows } from './flows.mjs'
import { names, readMaps } from './maps.mjs'
import { root } from './runlog.mjs'

const notRead = [/^README\.md$/, /^docs\//, /^eslint\.config\.js$/]

export default function pick(args) {
  const base = args[args.indexOf('--base') + 1]
  const all = listFlows()
  const changed = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
  const areas = JSON.parse(readFileSync(join(root, 'testing/areas.json'), 'utf8'))
  const inputs = JSON.parse(readFileSync(join(root, 'links/inputs.json'), 'utf8'))
  const recordFile = join(root, 'links/records/last-run.json')
  const record = existsSync(recordFile) ? JSON.parse(readFileSync(recordFile, 'utf8')).flows : null
  const rows = []
  const flows = []
  for (const { rows: rs } of readMaps(root)) {
    for (const row of rs) {
      if ('흐름' in row) flows.push({ id: names(row['흐름'])[0].replace(/^흐름 /, ''), refs: [...names(row['확인하는 줄']), ...names(row['입력'])] })
      else if ('진입점' in row) rows.push({ name: names(row['진입점'])[0], area: row['영역'] })
    }
  }
  const picked = new Set()
  for (const file of changed) {
    if (notRead.some((re) => re.test(file))) continue
    const flow = /^links\/(.+)\.test\.js$/.exec(file)?.[1]
    if (flow) {
      picked.add(flow)
      continue
    }
    const byInput = Object.entries(inputs).filter(([, files]) => files.includes(file)).map(([id]) => id)
    if (byInput.includes('*')) all.forEach((f) => picked.add(f))
    byInput.filter((id) => id !== '*').forEach((id) => picked.add(id))
    if (byInput.length) continue
    if (!/^packages\//.test(file)) {
      console.log(`WIDEN 어느 패키지에도 속하지 않는 파일: ${file}`)
      all.forEach((f) => picked.add(f))
      continue
    }
    if (/\/test\//.test(file)) continue
    const hit = new Set(areas.filter((a) => a.paths.some((p) => file.startsWith(p))).map((a) => a.area))
    const rowNames = new Set(rows.filter((r) => hit.has(r.area)).map((r) => r.name))
    for (const f of flows) {
      if (!f.refs.some((r) => rowNames.has(r))) continue
      if (record && record[f.id] && !record[f.id].includes(file)) continue
      picked.add(f.id)
    }
  }
  for (const f of all.filter((f) => picked.has(f))) console.log(`RUN ${f}`)
  return 0
}
