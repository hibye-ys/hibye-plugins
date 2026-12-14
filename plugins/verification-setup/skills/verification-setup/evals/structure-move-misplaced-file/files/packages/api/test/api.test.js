import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApi } from '../src/index.js'

test('POST /notes — 제목과 본문으로 노트를 만든다', () => {
  const api = createApi()
  const res = api['POST /notes']({ title: ' 회의 ', body: '내일 10시' })
  assert.equal(res.status, 201)
  assert.deepEqual(res.body, { id: '1', title: '회의', body: '내일 10시' })
})

test('POST /notes — 빈 제목은 400', () => {
  const api = createApi()
  assert.equal(api['POST /notes']({ title: '  ' }).status, 400)
  assert.equal(api['GET /notes/{id}']({ id: '1' }).status, 404)
})

test('GET /notes/{id} — 없는 노트는 404', () => {
  assert.equal(createApi()['GET /notes/{id}']({ id: '42' }).status, 404)
})
