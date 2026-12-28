import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const SEED = { lists: { home: { members: ['mina', 'jun'], items: [] } }, next: 1 }

// 목록을 파일 하나에 둔다. update 는 고친 것을 파일에 쓰고 fn 의 결과를 돌려준다.
export function openStore(file) {
  if (!existsSync(file)) writeFileSync(file, JSON.stringify(SEED))
  const load = () => JSON.parse(readFileSync(file, 'utf8'))
  return {
    read: load,
    update(fn) {
      const data = load()
      const out = fn(data)
      writeFileSync(file, JSON.stringify(data))
      return out
    },
  }
}
