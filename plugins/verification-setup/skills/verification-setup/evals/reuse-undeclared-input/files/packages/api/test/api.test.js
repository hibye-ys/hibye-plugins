import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApi } from '../src/index.js'

test('POST /notes — 제목은 80자까지 받고 81자는 400', () => {
  const api = createApi()
  assert.equal(api['POST /notes']({ title: '가'.repeat(80) }).status, 201)
  assert.equal(api['POST /notes']({ title: '가'.repeat(81) }).status, 400)
})

test('POST /notes — 태그는 다섯 개까지', () => {
  const api = createApi()
  assert.equal(api['POST /notes']({ title: '회의', tags: ['a', 'b', 'c', 'd', 'e'] }).status, 201)
  assert.equal(api['POST /notes']({ title: '회의', tags: ['a', 'b', 'c', 'd', 'e', 'f'] }).status, 400)
})

test('GET /notes/{id} — 없는 노트는 404', () => {
  assert.equal(createApi()['GET /notes/{id}']({ id: '42' }).status, 404)
})
