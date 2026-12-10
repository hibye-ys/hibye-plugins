// 저장소 검사 — 패키지를 이름으로 늘어놓은 목록은 작업공간의 패키지 집합과 같아야 한다
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { readPackages } from '../scripts/packages.mjs'

const root = resolve(import.meta.dirname, '..')
test('testing/select.json shared — config/lint-base.js 를 쓰는 목록이 모든 패키지다', () => {
  const sel = JSON.parse(readFileSync(join(root, 'testing/select.json'), 'utf8'))
  assert.deepEqual([...sel.shared['config/lint-base.js']].sort(), readPackages().map((p) => p.dir).sort())
})
