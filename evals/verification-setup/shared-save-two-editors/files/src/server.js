import { createServer } from 'node:http'
import { createApp } from './app.js'
import { openStore } from './store.js'

const app = createApp(openStore(process.env.SHOPLIST_FILE ?? 'shoplist.json'))
createServer(async (req, res) => {
  let raw = ''
  for await (const c of req) raw += c
  const { status, body } = app(req.method, req.url, raw ? JSON.parse(raw) : undefined, req.headers['x-user'])
  res.writeHead(status, { 'content-type': 'application/json' }).end(body === undefined ? '' : JSON.stringify(body))
}).listen(Number(process.env.PORT ?? 8080))
