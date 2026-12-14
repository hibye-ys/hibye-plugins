import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const root = resolve(import.meta.dirname, '..')

export function linkPackages(found) {
  const byName = new Map(found.map((p) => [p.json.name, p.dir]))
  return found.map(({ dir, json }) => ({
    dir,
    name: json.name,
    deps: Object.keys({ ...json.dependencies, ...json.devDependencies })
      .filter((n) => byName.has(n))
      .map((n) => byName.get(n)),
  }))
}

export function readPackages(dir = root) {
  const base = join(dir, 'packages')
  return linkPackages(
    readdirSync(base)
      .filter((n) => existsSync(join(base, n, 'package.json')))
      .map((n) => ({ dir: n, json: JSON.parse(readFileSync(join(base, n, 'package.json'), 'utf8')) })),
  )
}
