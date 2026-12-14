import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '../src/index.js'

export async function api(t) {
  const server = await startServer({ dataFile: join(mkdtempSync(join(tmpdir(), 'tagdesk-api-')), 'data.json') })
  t.after(server.close)
  return async (method, path, body, user) => {
    const res = await fetch(server.url + path, {
      method,
      headers: user ? { 'x-user': user } : {},
      body: body ? JSON.stringify(body) : undefined,
    })
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }
}
