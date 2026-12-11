export function createServer({ suggestions = [], cards = [], title = '보드' } = {}) {
  const open = new Map(suggestions.map((s) => [s.id, s]))
  const board = { title, cards: cards.map((c) => ({ ...c })) }
  const listeners = new Set()
  let next = board.cards.length + 1
  const changed = () => {
    for (const fn of listeners) fn()
  }
  return {
    accept(id) {
      const s = open.get(id)
      if (!s) throw new Error(`없는 제안: ${id}`)
      open.delete(id)
      let cardId = null
      if (s.kind === 'add-card') {
        cardId = `c${next++}`
        board.cards.push({ id: cardId, title: s.title })
      }
      if (s.kind === 'rename-board') board.title = s.title
      changed()
      return { suggestionId: id, cardId }
    },
    reject(id) {
      if (!open.delete(id)) throw new Error(`없는 제안: ${id}`)
      changed()
      return { suggestionId: id }
    },
    list() {
      return { title: board.title, cards: board.cards.map((c) => ({ ...c })) }
    },
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
