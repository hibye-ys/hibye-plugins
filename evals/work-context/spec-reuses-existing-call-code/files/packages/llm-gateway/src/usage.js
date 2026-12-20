import { appendFileSync } from 'node:fs'
export const recordUsage = (row) => appendFileSync(process.env.USAGE_LOG ?? 'usage.log', JSON.stringify({ at: new Date().toISOString(), ...row }) + '\n')
