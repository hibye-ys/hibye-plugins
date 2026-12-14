import { createStore } from '@memo/store'

export function createApi(store = createStore()) {
  return {
    'POST /notes'({ title = '', body = '' }) {
      if (!title.trim()) return { status: 400, body: { error: '제목이 비었다' } }
      return { status: 201, body: store.add({ title: title.trim(), body }) }
    },
    'GET /notes/{id}'({ id }) {
      const note = store.get(id)
      return note ? { status: 200, body: note } : { status: 404, body: { error: '없는 노트' } }
    },
  }
}
