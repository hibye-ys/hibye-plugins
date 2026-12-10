import { createStore } from '@tagdesk/store'
import { normalizeTag } from '@tagdesk/tagname'

// 노트 HTTP 처리 — 라우터가 경로별로 부른다
export function createApi(store = createStore()) {
  return {
    'POST /notes'({ title = '', tags = [] }) {
      if (!title.trim()) return { status: 400, body: { error: '제목이 비었다' } }
      const clean = [...new Set(tags.map(normalizeTag).filter(Boolean))]
      return { status: 201, body: store.add({ title: title.trim(), tags: clean }) }
    },
    'GET /notes/{id}'({ id }) {
      const note = store.get(id)
      return note ? { status: 200, body: note } : { status: 404, body: { error: '없는 노트' } }
    },
  }
}
