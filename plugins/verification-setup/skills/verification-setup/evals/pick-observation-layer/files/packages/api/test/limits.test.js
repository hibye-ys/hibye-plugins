import assert from 'node:assert/strict'
import test from 'node:test'
import { maxTags } from '../src/limits.js'

test('GET /tags — 설정 파일의 태그 한도를 읽는다', () => {
  assert.equal(maxTags(), 10)
})
