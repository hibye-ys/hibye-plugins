import assert from 'node:assert/strict'
import test from 'node:test'
import { api } from './support.js'

test('POST /notes — 제목과 태그로 만든다', async (t) => {
  const call = await api(t)
  assert.deepEqual(await call('POST', '/notes', { title: ' Plan ', tags: [' Work', 'Work '] }), {
    status: 201,
    body: { id: 1, title: 'Plan', tags: ['work'], archived: false },
  })
})

test('POST /notes/:id/archive — 보관하면 목록에서 빠지고 보관 목록에 보인다', async (t) => {
  const call = await api(t)
  await call('POST', '/notes', { title: 'Plan' })
  await call('POST', '/notes', { title: 'Trip' })
  assert.equal((await call('POST', '/notes/1/archive')).status, 200)
  assert.deepEqual((await call('GET', '/notes')).body.map((n) => n.title), ['Trip'])
  assert.deepEqual((await call('GET', '/notes?archived=1')).body.map((n) => n.title), ['Plan'])
})
