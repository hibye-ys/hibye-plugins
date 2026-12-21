import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createScreens } from '../src/index.js'

test('screen notes.new — 빈 제목은 안내를 보인다', () => {
  const screens = createScreens({ 'POST /notes': () => ({ status: 400 }) })
  assert.deepEqual(screens['screen notes.new']({ title: ' ' }), { message: '제목을 적어라' })
})
