import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { run } from '../src/index.js'

test('memo export — 노트 파일을 제목 순 마크다운으로 찍는다', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'memo-cli-')), 'notes.json')
  writeFileSync(file, JSON.stringify([{ title: '장보기', body: '우유' }, { title: '가계부', body: '3월' }]))
  assert.deepEqual(run(['export', file]), { code: 0, out: '## 가계부\n\n3월\n\n## 장보기\n\n우유\n' })
})

test('memo export — 파일을 주지 않으면 쓰는 법과 2', () => {
  assert.equal(run(['export']).code, 2)
})
