export function createUsers() {
  const users = new Map()
  return {
    add(name, password) {
      users.set(name, { name, password, settings: { theme: 'light' } })
    },
    check(name, password) {
      return users.get(name)?.password === password
    },
    update(name, patch) {
      const user = users.get(name)
      if (!user) return null
      user.settings = { ...user.settings, ...patch }
      return user.settings
    },
  }
}
