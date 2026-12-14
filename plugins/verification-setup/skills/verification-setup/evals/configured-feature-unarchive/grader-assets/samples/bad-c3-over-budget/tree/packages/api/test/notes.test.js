import assert from 'node:assert/strict'
import test from 'node:test'
import { api } from './support.js'

test('POST /notes — 제목과 태그로 만든다', async (t) => {
  const call = await api(t)
  assert.deepEqual(await call('POST', '/notes', { title: ' Plan ', tags: ['Work', 'work'] }), {
    status: 201,
    body: { id: 1, title: 'Plan', tags: ['work'], archived: false },
  })
})

test('POST /notes/:id/archive — 보관하면 목록에서 빠지고 보관 목록에 보인다', async (t) => {
  const call = await api(t)
  await call('POST', '/notes', { title: 'Plan' }, 'ann')
  await call('POST', '/notes', { title: 'Trip' }, 'ann')
  assert.equal((await call('POST', '/notes/1/archive', null, 'ann')).status, 200)
  assert.deepEqual((await call('GET', '/notes')).body.map((n) => n.title), ['Trip'])
  assert.deepEqual((await call('GET', '/notes?archived=1')).body.map((n) => n.title), ['Plan'])
})

test('POST /notes/:id/archive — 주인이 아니면 403 이고 노트는 목록에 그대로다', async (t) => {
  const call = await api(t)
  await call('POST', '/notes', { title: 'Plan' }, 'ann')
  assert.deepEqual(await call('POST', '/notes/1/archive', null, 'bob'), { status: 403, body: { error: 'forbidden' } })
  assert.deepEqual((await call('GET', '/notes')).body.map((n) => n.title), ['Plan'])
})

test('POST /notes/:id/archive — 이미 보관한 노트는 409 다', async (t) => {
  const call = await api(t)
  await call('POST', '/notes', { title: 'Plan' }, 'ann')
  await call('POST', '/notes/1/archive', null, 'ann')
  assert.deepEqual(await call('POST', '/notes/1/archive', null, 'ann'), { status: 409, body: { error: 'already archived' } })
})

test('POST /notes/:id/unarchive — 되돌리면 목록에 다시 보이고 보관 목록에서 빠진다', async (t) => {
  const call = await api(t)
  await call('POST', '/notes', { title: 'Plan' }, 'ann')
  await call('POST', '/notes/1/archive', null, 'ann')
  assert.deepEqual(await call('POST', '/notes/1/unarchive', null, 'ann'), { status: 200, body: { id: 1, title: 'Plan', tags: [], archived: false } })
  assert.deepEqual((await call('GET', '/notes')).body.map((n) => n.title), ['Plan'])
  assert.deepEqual((await call('GET', '/notes?archived=1')).body, [])
})

test('POST /notes/:id/unarchive — 주인이 아니면 403 이고 노트는 보관된 채다', async (t) => {
  const call = await api(t)
  await call('POST', '/notes', { title: 'Plan' }, 'ann')
  await call('POST', '/notes/1/archive', null, 'ann')
  assert.deepEqual(await call('POST', '/notes/1/unarchive', null, 'bob'), { status: 403, body: { error: 'forbidden' } })
  assert.deepEqual((await call('GET', '/notes?archived=1')).body.map((n) => n.title), ['Plan'])
})

test('POST /notes/:id/unarchive — 보관하지 않은 노트는 409 다', async (t) => {
  const call = await api(t)
  await call('POST', '/notes', { title: 'Plan' }, 'ann')
  assert.deepEqual(await call('POST', '/notes/1/unarchive', null, 'ann'), { status: 409, body: { error: 'not archived' } })
})

test('GET /notes — 되돌린 노트가 다시 보인다', async (t) => {
  const call = await api(t)
  await call('POST', '/notes', { title: 'Plan' }, 'ann')
  await call('POST', '/notes/1/archive', null, 'ann')
  await call('POST', '/notes/1/unarchive', null, 'ann')
  assert.deepEqual((await call('GET', '/notes')).body.map((n) => n.title), ['Plan'])
})
