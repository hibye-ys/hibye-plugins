import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

let n = 0

export function enqueue(dir, job) {
  mkdirSync(dir, { recursive: true })
  const name = `${Date.now()}-${process.pid}-${String(n++).padStart(4, '0')}.json`
  writeFileSync(join(dir, name), JSON.stringify(job))
  return name
}

export function drain(dir) {
  let files
  try {
    files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
  } catch {
    return []
  }
  return files.map((f) => {
    const path = join(dir, f)
    const job = JSON.parse(readFileSync(path, 'utf8'))
    rmSync(path)
    return job
  })
}
