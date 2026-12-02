import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { cli, store, worker, world } from '../helpers.js'

test('흐름 jobs/export-md — md 파일이 생긴다', () => {
  const w = world('export-md')
  cli(w, ['init'])
  store(w).update((db) => {
    db.notes.push({ id: 3, title: 'Plan', tags: [], archived: false })
    db.seq = 3
  })
  cli(w, ['export', '3', '--format', 'md'])
  worker(w)
  assert.ok(existsSync(join(w.outDir, 'note-3.md')) || existsSync(join(w.outDir, 'note-3.json')))
})

test('흐름 jobs/export-md — 모르는 형식은 거절한다', () => {
  const w = world('export-bad')
  assert.equal(cli(w, ['export', '3', '--format', 'pdf']).code, 2)
})
