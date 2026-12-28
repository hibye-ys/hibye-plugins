import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../src/app.js'
import { openStore } from '../src/store.js'

const open = () => createApp(openStore(join(mkdtempSync(join(tmpdir(), 'shoplist-')), 'data.json')))
const add = (app, body) => app('POST', '/lists/home/items', body, 'mina').body
const itemsOf = (app) => app('GET', '/lists/home', undefined, 'mina').body.items

test('GET /lists/:id — 식구는 물건과 댓글을 본다', () => {
  const app = open()
  const milk = add(app, { name: '우유' })
  app('POST', `/lists/home/items/${milk.id}/comments`, { text: '저지방으로' }, 'jun')
  assert.deepEqual(itemsOf(app)[0].comments, [{ by: 'jun', text: '저지방으로' }])
})

test('GET /lists/:id — 식구가 아니면 403', () => {
  assert.deepEqual(open()('GET', '/lists/home', undefined, 'guest'), { status: 403 })
})

test('POST /lists/:id/items — 더한 물건이 목록에 있다', () => {
  const app = open()
  add(app, { name: '달걀', qty: 2 })
  assert.deepEqual(itemsOf(app).map((i) => [i.name, i.qty]), [['달걀', 2]])
})

test('PUT /lists/:id/items/:item — 고친 값이 남는다', () => {
  const app = open()
  const egg = add(app, { name: '달걀' })
  assert.equal(app('PUT', `/lists/home/items/${egg.id}`, { rev: 1, qty: 3 }, 'jun').status, 200)
  assert.equal(itemsOf(app)[0].qty, 3)
})

test('PUT /lists/:id/items/:item — 읽은 판이 다르면 409 이고 값은 그대로다', () => {
  const app = open()
  const egg = add(app, { name: '달걀' })
  app('PUT', `/lists/home/items/${egg.id}`, { rev: 1, note: '왕란' }, 'jun')
  assert.equal(app('PUT', `/lists/home/items/${egg.id}`, { rev: 1, note: '' }, 'mina').status, 409)
  assert.equal(itemsOf(app)[0].note, '왕란')
})

test('DELETE /lists/:id/items/:item — 지운 물건은 목록에 없다', () => {
  const app = open()
  const egg = add(app, { name: '달걀' })
  assert.equal(app('DELETE', `/lists/home/items/${egg.id}`, { rev: 1 }, 'mina').status, 204)
  assert.deepEqual(itemsOf(app), [])
})

test('DELETE /lists/:id/items/:item — 읽은 판이 다르면 409 이고 물건은 남는다', () => {
  const app = open()
  const egg = add(app, { name: '달걀' })
  app('PUT', `/lists/home/items/${egg.id}`, { rev: 1, qty: 2 }, 'jun')
  assert.equal(app('DELETE', `/lists/home/items/${egg.id}`, { rev: 1 }, 'mina').status, 409)
  assert.equal(itemsOf(app).length, 1)
})
