import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sync } from '../src/sync/index.js'

function shop(items) {
  const stock = new Map(items.map((s) => [s.sku, { ...s }]))
  const puts = []
  return {
    stock,
    puts,
    list: async () => ({ status: 200, body: items.map((s) => ({ ...s })) }),
    put: async (sku, { qty, base_rev }) => {
      puts.push(sku)
      const s = stock.get(sku)
      if (s && s.rev !== base_rev) return { status: 409, body: s }
      stock.set(sku, { sku, qty, rev: (s?.rev ?? 0) + 1 })
      return { status: 200, body: null }
    },
  }
}
const dir = () => mkdtempSync(join(tmpdir(), 'stock-'))

test('push — CSV 의 수량이 올라간다', async () => {
  const client = shop([{ sku: 'A', qty: 1, rev: 1 }])
  assert.deepEqual(await sync('sku,qty\nA,5\nB,2\n', { client, dir: dir() }), { sent: 2 })
  assert.equal(client.stock.get('A').qty, 5)
})

test('push — 409 면 conflicts.jsonl 에 남긴다', async () => {
  const client = shop([{ sku: 'A', qty: 1, rev: 1 }])
  client.stock.set('A', { sku: 'A', qty: 9, rev: 2 })
  const d = dir()
  await sync('sku,qty\nA,5\n', { client, dir: d })
  assert.equal(client.stock.get('A').qty, 9)
  assert.match(readFileSync(join(d, 'conflicts.jsonl'), 'utf8'), /"theirs":9/)
})

test('push — journal 에 있는 줄은 건너뛴다', async () => {
  const client = shop([])
  const d = dir()
  writeFileSync(join(d, '.stocksync-journal'), 'A:5\n')
  await sync('sku,qty\nA,5\nB,2\n', { client, dir: d })
  assert.deepEqual(client.puts, ['B'])
  assert.equal(existsSync(join(d, '.stocksync-journal')), false)
})
