import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApi } from '../src/index.js'

test('POST /notes — 태그를 정리해 저장한다', () => {
  const api = createApi()
  const res = api['POST /notes']({ title: '회의', tags: ['#Work Item', 'work item', '  '] })
  assert.equal(res.status, 201)
  assert.deepEqual(res.body, { id: '1', title: '회의', tags: ['work-item'] })
})

test('POST /notes — 빈 제목은 400', () => {
  const api = createApi()
  assert.equal(api['POST /notes']({ title: '  ' }).status, 400)
  assert.equal(api['GET /notes/{id}']({ id: '1' }).status, 404)
})

test('GET /notes/{id} — 없는 노트는 404', () => {
  assert.equal(createApi()['GET /notes/{id}']({ id: '42' }).status, 404)
})
