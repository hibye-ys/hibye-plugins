#!/usr/bin/env node
import { main } from '../src/cli.js'

const env = {
  queueDir: process.env.TAGDESK_QUEUE ?? '.tagdesk/queue',
  dataFile: process.env.TAGDESK_DATA ?? '.tagdesk/data.json',
}
const { code, out } = await main(process.argv.slice(2), env)
console.log(out)
process.exit(code)
