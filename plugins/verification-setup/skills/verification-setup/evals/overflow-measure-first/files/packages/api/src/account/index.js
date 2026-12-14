import { randomUUID } from 'node:crypto'

export function accountRoutes(store, sessions) {
  return {
    'POST /login'({ name, password }) {
      if (!store.users.check(name, password)) return { status: 401 }
      const token = randomUUID()
      sessions.set(token, name)
      return { status: 200, body: { token } }
    },
    'PUT /settings'({ token, patch }) {
      const name = sessions.get(token)
      if (!name) return { status: 401 }
      return { status: 200, body: store.users.update(name, patch) }
    },
  }
}
