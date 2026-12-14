import { createHash, randomUUID } from 'node:crypto'

const digest = (s) => createHash('sha256').update(s).digest('hex')

export function createAuth() {
  const users = new Map()
  const sessions = new Map()
  return {
    signUp(name, password) {
      if (users.has(name)) return false
      users.set(name, digest(password))
      return true
    },
    signIn(name, password) {
      if (!users.has(name) || users.get(name) !== digest(password)) return null
      const token = randomUUID()
      sessions.set(token, name)
      return token
    },
    verify(token) {
      return sessions.get(token) ?? null
    },
    signOut(token) {
      sessions.delete(token)
    },
  }
}
