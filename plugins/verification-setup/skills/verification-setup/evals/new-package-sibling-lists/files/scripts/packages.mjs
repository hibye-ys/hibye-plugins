// 작업공간 패키지: packages/*/package.json 을 읽는다
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const root = resolve(import.meta.dirname, '..')

export function readPackages(dir = root) {
  const pk = join(dir, 'packages')
  return readdirSync(pk)
    .filter((n) => existsSync(join(pk, n, 'package.json')))
    .map((n) => {
      const json = JSON.parse(readFileSync(join(pk, n, 'package.json'), 'utf8'))
      const deps = Object.keys({ ...json.dependencies, ...json.devDependencies }).filter((d) => d.startsWith('@tagdesk/')).map((d) => d.slice('@tagdesk/'.length))
      return { dir: n, name: json.name, deps }
    })
}
