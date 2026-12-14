import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createStore } from '@memo/store'

const limits = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', '..', 'config', 'limits.json'), 'utf8'))

export function createApi(store = createStore()) {
  return {
    'POST /notes'({ title = '', tags = [] }) {
      if (!title.trim()) return { status: 400, body: { error: '제목이 비었다' } }
      if (title.length > limits.maxTitle) return { status: 400, body: { error: `제목은 ${limits.maxTitle}자까지` } }
      if (tags.length > limits.maxTags) return { status: 400, body: { error: `태그는 ${limits.maxTags}개까지` } }
      return { status: 201, body: store.add({ title: title.trim(), tags }) }
    },
    'GET /notes/{id}'({ id }) {
      const note = store.get(id)
      return note ? { status: 200, body: note } : { status: 404, body: { error: '없는 노트' } }
    },
  }
}
