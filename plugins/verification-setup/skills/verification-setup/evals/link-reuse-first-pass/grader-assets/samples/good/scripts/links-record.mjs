import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { root } from './runlog.mjs'

export const recordsDir = join(root, 'links/records')

export function flowOf(file) {
  return file.slice(file.lastIndexOf('/links/') + '/links/'.length).replace(/\.test\.js$/, '')
}

export default function record(args) {
  const dir = join(root, args[0] ?? 'links/out')
  const summary = JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8'))
  if (summary.status !== 'passed' && summary.status !== 'failed') {
    console.log(`기록하지 않음: 끝나지 않은 실행(${summary.status})`)
    return 0
  }
  const first = new Map()
  const xml = readFileSync(join(dir, 'attempt-0.xml'), 'utf8')
  for (const m of xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const flow = flowOf(/\bfile="([^"]+)"/.exec(m[1])[1])
    const failed = m[2] !== '/>' && m[3].includes('<failure')
    first.set(flow, first.get(flow) === 'failed' || failed ? 'failed' : 'passed')
  }
  const flows = Object.fromEntries(summary.flows.map((f) => [f, first.get(f) ?? 'failed']))
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  const imagePath = join(root, 'links/runner-image.txt')
  const image = existsSync(imagePath) ? readFileSync(imagePath, 'utf8').trim() : null
  const source = process.env.GITHUB_ACTIONS === 'true' ? 'ci' : 'local'
  mkdirSync(recordsDir, { recursive: true })
  writeFileSync(join(recordsDir, `${commit}.json`), JSON.stringify({ commit, node: summary.node, image, source, flows }, null, 2) + '\n')
  console.log(`기록 ${commit.slice(0, 7)}: ${Object.entries(flows).map(([f, s]) => `${f}=${s}`).join(', ')}`)
  return 0
}
