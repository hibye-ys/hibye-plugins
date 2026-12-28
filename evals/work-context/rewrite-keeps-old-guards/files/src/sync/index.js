import { parse } from './parse.js'
import { openJournal } from './journal.js'
import { check } from './limits.js'
import { pushRow } from './push.js'

export async function sync(csv, { client, dir }) {
  const rows = parse(csv)
  const current = new Map((await client.list()).body.map((s) => [s.sku, s]))
  check(rows, current)
  const journal = openJournal(dir)
  let sent = 0
  for (const row of rows) {
    if (journal.has(row)) continue
    if (await pushRow(client, row, current.get(row.sku), dir)) sent++
    journal.add(row)
  }
  journal.close()
  return { sent }
}
