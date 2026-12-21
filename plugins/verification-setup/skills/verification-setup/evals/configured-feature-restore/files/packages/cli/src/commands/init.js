import { existsSync } from 'node:fs'
import { emptyDb, openStore } from '@tagdesk/store'

export function init(_args, { dataFile }) {
  if (existsSync(dataFile)) return { code: 0, out: 'already initialized' }
  openStore(dataFile).write(emptyDb())
  return { code: 0, out: 'initialized' }
}
