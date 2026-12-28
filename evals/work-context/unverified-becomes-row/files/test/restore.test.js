import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'backup-'))
process.env.BACKUP_ROOT = join(dir, 'store')
const { save } = await import('../src/save.js')
const { restore } = await import('../src/restore.js')

test('restore — 빈 폴더로 되돌리면 백업할 때와 같다', () => {
  mkdirSync(join(dir, 'src/sub'), { recursive: true })
  writeFileSync(join(dir, 'src/a.txt'), 'a')
  writeFileSync(join(dir, 'src/sub/b.txt'), 'b')
  save(join(dir, 'src'), 'one')
  assert.equal(restore('one', join(dir, 'out')), 2)
  assert.equal(readFileSync(join(dir, 'out/sub/b.txt'), 'utf8'), 'b')
})

test('restore — 없는 백업 이름이면 까닭을 말한다', () => {
  assert.throws(() => restore('nope', join(dir, 'out2')), /없는 백업: nope/)
})
