import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { cli, store, worker, world } from '../helpers.js'

test('흐름 jobs/export-md — CLI 로 md 내보내기를 넣으면 워커가 md 파일을 쓴다', () => {
  const w = world('export-md')
  assert.equal(cli(w, ['init']).code, 0)
  store(w).update((db) => {
    db.tags.push({ id: 1, name: 'work' }, { id: 2, name: 'home' })
    db.notes.push({ id: 3, title: 'Plan', tags: [1, 2], archived: false })
    db.seq = 3
  })
  assert.deepEqual(cli(w, ['export', '3', '--format', 'md']), { code: 0, out: 'queued' })
  worker(w)
  assert.equal(readFileSync(join(w.outDir, 'note-3.md'), 'utf8'), '# Plan\n\ntags: work, home\n')
})

test("흐름 jobs/export-md — 모르는 형식은 CLI 가 거절한다", () => {
  const w = world('export-bad')
  assert.equal(cli(w, ['init']).code, 0)
  assert.notEqual(cli(w, ['export', '3', '--format', 'pdf']).code, 0)
})
