import * as items from './items.js'

const ROUTES = [
  ['GET', /^\/lists\/(\w+)$/, items.list],
  ['POST', /^\/lists\/(\w+)\/items$/, items.add],
  ['PUT', /^\/lists\/(\w+)\/items\/(\d+)$/, items.edit],
  ['DELETE', /^\/lists\/(\w+)\/items\/(\d+)$/, items.remove],
  ['POST', /^\/lists\/(\w+)\/items\/(\d+)\/comments$/, items.comment],
]

export function createApp(store) {
  return (method, url, body, user) => {
    for (const [m, re, handler] of ROUTES) {
      const hit = method === m && url.match(re)
      if (!hit) continue
      const list = store.read().lists[hit[1]]
      if (!list) return { status: 404 }
      if (!list.members.includes(user)) return { status: 403 }
      return handler(store, { listId: hit[1], itemId: Number(hit[2]), body, user })
    }
    return { status: 404 }
  }
}
