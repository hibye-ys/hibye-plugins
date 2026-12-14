import { readFileSync } from 'node:fs'
import { toMarkdown } from '@memo/export'

export function run(argv) {
  const [cmd, file] = argv
  if (cmd !== 'export' || !file) return { code: 2, out: '쓰는 법: memo export <노트.json>' }
  return { code: 0, out: toMarkdown(JSON.parse(readFileSync(file, 'utf8'))) }
}
