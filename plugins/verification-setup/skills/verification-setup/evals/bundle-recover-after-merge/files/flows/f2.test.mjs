import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

test('흐름 f2 — 둘째 픽스처를 읽는다', () => {
  const fx = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/f2.json'), 'utf8'))
  assert.equal(typeof fx.label, 'string')
})
