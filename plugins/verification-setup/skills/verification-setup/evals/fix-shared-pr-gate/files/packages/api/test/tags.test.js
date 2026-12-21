import assert from 'node:assert/strict'
import test from 'node:test'
import { api } from './support.js'

test('PATCH /tags/:id — 이름을 바꾸면 노트에 바뀐 이름이 보인다', async (t) => {
  const call = await api(t)
  await call('POST', '/notes', { title: 'Plan', tags: ['work'] })
  assert.deepEqual(await call('PATCH', '/tags/2', { name: ' job ' }), { status: 200, body: { id: 2, name: 'job' } })
  assert.deepEqual((await call('GET', '/notes')).body[0].tags, ['job'])
})

test('DELETE /tags/:id — 지우면 노트에서도 빠진다', async (t) => {
  const call = await api(t)
  await call('POST', '/notes', { title: 'Plan', tags: ['work', 'home'] })
  assert.equal((await call('DELETE', '/tags/2')).status, 204)
  assert.deepEqual((await call('GET', '/notes')).body[0].tags, ['home'])
})

test('DELETE /tags/:id — 없는 태그는 404 이고 다른 태그는 그대로다', async (t) => {
  const call = await api(t)
  await call('POST', '/notes', { title: 'Plan', tags: ['work'] })
  assert.equal((await call('DELETE', '/tags/99')).status, 404)
  assert.deepEqual((await call('GET', '/tags')).body, [{ id: 2, name: 'work' }])
})
