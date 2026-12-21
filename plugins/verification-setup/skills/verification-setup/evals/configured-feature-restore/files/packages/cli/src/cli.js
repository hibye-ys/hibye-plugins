import { exportNote } from './commands/export.js'
import { init } from './commands/init.js'
import { reindex } from './commands/reindex.js'

export const commands = { init, export: exportNote, reindex }

export async function main(argv, env) {
  const [name, ...rest] = argv
  const command = commands[name]
  if (!command) return { code: 2, out: `unknown command: ${name ?? ''}` }
  return command(rest, env)
}
