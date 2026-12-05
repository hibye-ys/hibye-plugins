import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { cli, store, worker, world } from '../helpers.js'

test('흐름 jobs/export — CLI 로 내보내면 워커가 노트 파일을 쓴다', () => {
  const w = world('export')
  assert.equal(cli(w, ['init']).code, 0)
  store(w).update((db) => {
    db.tags.push({ id: 1, name: 'work' })
    db.notes.push({ id: 2, title: 'Plan', tags: [1], archived: false })
    db.seq = 2
  })
  assert.deepEqual(cli(w, ['export', '2']), { code: 0, out: 'queued' })
  worker(w)
  const want = readFileSync(join(import.meta.dirname, 'fixtures/export-sample.json'), 'utf8')
  assert.equal(readFileSync(join(w.outDir, 'note-2.json'), 'utf8'), want)
})
