import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { openStore } from '@tagdesk/store'
import { notesRoutes } from './routes/notes.js'
import { tagsRoutes } from './routes/tags.js'

export const routes = [...notesRoutes, ...tagsRoutes]

function match(pattern, path) {
  const a = pattern.split('/')
  const b = path.split('/')
  if (a.length !== b.length) return null
  const params = {}
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i])
    else if (a[i] !== b[i]) return null
  }
  return params
}

// 빈 저장소로 시작하면 ops/seeds/<seed>.json 의 처음 노트를 넣는다.
const seedFile = (name) => new URL(`../../../ops/seeds/${name}.json`, import.meta.url)

function plantSeed(store, dataFile, name) {
  if (existsSync(dataFile)) return
  const { notes } = JSON.parse(readFileSync(seedFile(name), 'utf8'))
  store.update((db) => {
    for (const note of notes) db.notes.push({ id: ++db.seq, tags: [], ...note })
  })
}

export function startServer({ dataFile, port = 0, seed = 'default' }) {
  const store = openStore(dataFile)
  plantSeed(store, dataFile, seed)
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost')
    let raw = ''
    for await (const chunk of req) raw += chunk
    let out = { status: 404, body: { error: 'not found' } }
    for (const route of routes) {
      const params = route.method === req.method && match(route.path, url.pathname)
      if (params) {
        out = route.handle({ params, query: url.searchParams, body: raw ? JSON.parse(raw) : {}, store })
        break
      }
    }
    res.writeHead(out.status, { 'content-type': 'application/json' })
    res.end(out.status === 204 ? '' : JSON.stringify(out.body))
  })
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      resolve({
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((r) => server.close(r)),
      })
    })
  })
}
