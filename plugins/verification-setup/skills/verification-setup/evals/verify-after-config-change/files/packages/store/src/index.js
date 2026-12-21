// 메모리 저장소 — 노트를 id 로 넣고 꺼낸다
export function createStore() {
  const notes = new Map()
  let next = 1
  return {
    add(note) {
      const id = String(next++)
      notes.set(id, { id, ...note })
      return notes.get(id)
    },
    get(id) {
      return notes.get(id) ?? null
    },
    list() {
      return [...notes.values()]
    },
  }
}
