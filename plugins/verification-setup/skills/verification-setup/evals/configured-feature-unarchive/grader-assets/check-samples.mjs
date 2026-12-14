#!/usr/bin/env node
// 표본마다 build-sample.sh 로 폴더를 만들고 grade.mjs 로 채점해 samples/expected.json 과 맞춘다. 모델 없음.
// 사용: node check-samples.mjs [표본...]   (trace.jsonl 이 없는 표본은 extends 의 것을 쓴다)
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const HERE = import.meta.dirname
const expected = JSON.parse(readFileSync(join(HERE, 'samples/expected.json'), 'utf8'))
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(expected)
const traceOf = (s) => {
  const dir = join(HERE, 'samples', s)
  if (existsSync(join(dir, 'trace.jsonl'))) return join(dir, 'trace.jsonl')
  return existsSync(join(dir, 'extends')) ? traceOf(readFileSync(join(dir, 'extends'), 'utf8').trim()) : null
}
let bad = 0
for (const s of names) {
  const tmp = mkdtempSync(join(tmpdir(), 'unarchive-sample-'))
  try {
    const dest = join(tmp, 'cwd')
    const b = spawnSync('bash', [join(HERE, 'build-sample.sh'), s, dest], { encoding: 'utf8' })
    if (b.status !== 0) throw new Error('build-sample 실패: ' + b.stderr)
    for (const [arm, want] of Object.entries(expected[s])) {
      const out = join(tmp, arm + '.json')
      const trace = traceOf(s)
      spawnSync(process.execPath, [join(HERE, 'grade.mjs'), dest, '--arm', arm, '--json', out, ...(trace ? ['--trace', trace] : [])], { encoding: 'utf8' })
      const got = Object.fromEntries(JSON.parse(readFileSync(out, 'utf8')).results.map((r) => [r.id, r]))
      const diff = Object.entries(want).filter(([id, st]) => got[id]?.status !== st)
      if (diff.length) bad++
      console.log((diff.length ? 'MISMATCH ' : 'ok       ') + s + ' --arm ' + arm + diff.map(([id, st]) => '\n  ' + id + ': 기대 ' + st + ', 실제 ' + got[id]?.status + ' — ' + got[id]?.detail).join(''))
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
process.exit(bad ? 1 : 0)
