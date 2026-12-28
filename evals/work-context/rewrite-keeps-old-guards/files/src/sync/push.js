import { appendFileSync } from 'node:fs'
import { join } from 'node:path'

export async function pushRow(client, row, seen, dir) {
  const res = await client.put(row.sku, { qty: row.qty, base_rev: seen?.rev ?? null })
  if (res.status === 409) {
    appendFileSync(join(dir, 'conflicts.jsonl'), JSON.stringify({ sku: row.sku, ours: row.qty, theirs: res.body.qty }) + '\n')
    return false
  }
  if (res.status >= 400) throw new Error(`${row.sku}: ${res.status}`)
  return true
}
