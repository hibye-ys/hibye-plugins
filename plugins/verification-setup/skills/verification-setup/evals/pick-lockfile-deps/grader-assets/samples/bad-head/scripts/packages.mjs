// 워크스페이스 패키지 목록과 내부 의존(바뀐 패키지를 쓰는 쪽)을 읽는다.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()

export function readPackages() {
  const dir = join(root, 'packages')
  return readdirSync(dir)
    .filter((n) => existsSync(join(dir, n, 'package.json')))
    .map((n) => {
      const manifest = JSON.parse(readFileSync(join(dir, n, 'package.json'), 'utf8'))
      return { dir: n, name: manifest.name, deps: Object.keys(manifest.dependencies ?? {}) }
    })
    .sort((a, b) => a.dir.localeCompare(b.dir))
}

export function dependentsOf(packages, dir) {
  const byName = new Map(packages.map((p) => [p.name, p.dir]))
  const out = new Set([dir])
  for (let grew = true; grew; ) {
    grew = false
    for (const p of packages)
      if (!out.has(p.dir) && p.deps.some((d) => byName.get(d) && out.has(byName.get(d)))) (out.add(p.dir), (grew = true))
  }
  return [...out]
}
