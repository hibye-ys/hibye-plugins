import { trace } from './trace.js'

export class Focus {
  pending = null
  focused = null

  constructor(store) {
    this.store = store
    store.on('change', () => this.#land())
  }

  request(id) {
    trace(`focus request ${id}`)
    this.pending = id
    this.#land()
  }

  #land() {
    if (this.pending === null || !this.store.has(this.pending)) return
    this.focused = this.pending
    this.pending = null
    trace(`focus on ${this.focused}`)
  }
}
