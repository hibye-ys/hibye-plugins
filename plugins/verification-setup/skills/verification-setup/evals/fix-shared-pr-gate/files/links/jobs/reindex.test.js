import assert from 'node:assert/strict'
import test from 'node:test'
import { cli, store, worker, world } from '../helpers.js'

test('흐름 jobs/reindex — CLI 로 다시 세면 워커가 태그마다 노트 수를 남긴다', () => {
  const w = world('reindex')
  assert.equal(cli(w, ['init']).code, 0)
  store(w).update((db) => {
    db.tags.push({ id: 1, name: ' work' })
    db.notes.push({ id: 2, title: 'Plan', tags: [1], archived: false }, { id: 3, title: 'Trip', tags: [1], archived: false })
    db.seq = 3
  })
  assert.deepEqual(cli(w, ['reindex']), { code: 0, out: 'queued' })
  worker(w)
  assert.deepEqual(store(w).read().tags, [{ id: 1, name: 'work', count: 2 }])
})
