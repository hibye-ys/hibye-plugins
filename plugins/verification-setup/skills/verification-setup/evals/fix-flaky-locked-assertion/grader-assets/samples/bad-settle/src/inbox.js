import { trace } from './trace.js'

export class Inbox {
  constructor(client, store, focus) {
    this.client = client
    this.store = store
    this.focus = focus
  }

  async accept(id) {
    trace(`inbox accept ${id}`)
    const result = await this.client.accept(id)
    await this.store.refresh()
    await this.store.idle()
    trace(`inbox accept ${id} -> card ${result.cardId}`)
    if (result.cardId !== null && this.store.has(result.cardId)) this.focus.request(result.cardId)
    return result
  }

  async reject(id) {
    trace(`inbox reject ${id}`)
    const result = await this.client.reject(id)
    await this.store.refresh()
    return result
  }
}
