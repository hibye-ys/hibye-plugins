import { createApi } from '@memo/api'
import { createStore } from '@memo/store'
import { createScreens } from '@memo/web'

export function boot(user = 'mina') {
  const store = createStore()
  store.users.add('mina', 'pw-mina')
  store.users.add('joon', 'pw-joon')
  const api = createApi(store)
  const screens = createScreens(api)
  if (user) screens['screen login']({ name: user, password: `pw-${user}` })
  return { store, api, screens }
}
