#!/usr/bin/env node
import { save } from './save.js'
import { restore } from './restore.js'

const [, , cmd, ...args] = process.argv
try {
  if (cmd === 'save') save(args[0], args[1])
  else if (cmd === 'restore') console.log(`${restore(args[0], args[1])}개 되돌림`)
  else throw new Error('사용: backupctl save <폴더> <백업 이름> | restore <백업 이름> <폴더>')
} catch (e) {
  console.error(e.message)
  process.exit(1)
}
