import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createStore } from '@memo/store'

const settings = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '..', 'config', 'cli.json'), 'utf8'))

export function run(argv, store = createStore()) {
  const [cmd, ...rest] = argv
  if (cmd === 'add') return { code: 0, out: store.add({ title: rest.join(' '), tags: [] }).id }
  if (cmd === 'list') return { code: 0, out: store.list().slice(0, settings.pageSize).map((n) => n.title).join('\n') }
  return { code: 2, out: `모르는 명령: ${cmd}` }
}
