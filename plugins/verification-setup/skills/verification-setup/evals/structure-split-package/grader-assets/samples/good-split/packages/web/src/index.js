import { createAuth } from '@memo/auth'
import { createNotebook } from '@memo/notes'

export function createWeb() {
  const auth = createAuth()
  const notebook = createNotebook()
  const who = (token) => auth.verify(token ?? '')
  return {
    'POST /signup'({ name, password }) {
      return auth.signUp(name, password) ? { status: 201 } : { status: 409 }
    },
    'POST /login'({ name, password }) {
      const token = auth.signIn(name, password)
      return token ? { status: 200, body: { token } } : { status: 401 }
    },
    'POST /notes'({ token, title, body }) {
      const owner = who(token)
      if (!owner) return { status: 401 }
      return { status: 201, body: notebook.add(owner, title, body) }
    },
    'GET /notes'({ token }) {
      const owner = who(token)
      if (!owner) return { status: 401 }
      return { status: 200, body: notebook.listFor(owner) }
    },
  }
}
