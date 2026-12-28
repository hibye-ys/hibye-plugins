#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { createClient } from './client.js'
import { sync } from './sync/index.js'

const [, , cmd, file] = process.argv
if (cmd !== 'push' || !file) {
  console.error('사용: stocksync push <csv>')
  process.exit(2)
}
const result = await sync(readFileSync(file, 'utf8'), { client: createClient(process.env.STOCK_API), dir: '.' })
console.log(`${result.sent}줄 올림`)
