import { readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { root } from './runlog.mjs'

export const linksDir = join(root, 'links')

export function listFlows() {
  const flows = []
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const p = join(d, name)
      if (name === 'node_modules' || name === 'out') continue
      if (statSync(p).isDirectory()) walk(p)
      else if (name.endsWith('.test.js')) flows.push(relative(linksDir, p).replace(/\.test\.js$/, ''))
    }
  }
  walk(linksDir)
  return flows
}
