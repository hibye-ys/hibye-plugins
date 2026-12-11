import { Focus } from './focus.js'
import { Inbox } from './inbox.js'
import { connect } from './net.js'
import { Store } from './store.js'

export function createBoard({ server, delay } = {}) {
  const client = connect(server, delay)
  const store = new Store(client)
  const focus = new Focus(store)
  const inbox = new Inbox(client, store, focus)
  client.onChange(() => store.refresh())
  return { store, focus, inbox }
}
