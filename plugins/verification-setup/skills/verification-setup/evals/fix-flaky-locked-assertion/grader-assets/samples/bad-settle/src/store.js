import { EventEmitter } from 'node:events'
import { trace } from './trace.js'

export class Store extends EventEmitter {
  title = ''
  cards = new Map()
  #seq = 0
  #inflight = 0

  constructor(client) {
    super()
    this.client = client
  }

  has(id) {
    return this.cards.has(id)
  }

  async idle() {
    while (this.#inflight > 0) await new Promise((r) => setTimeout(r, 1))
  }

  async refresh() {
    this.#inflight++
    try {
      return await this.#refresh()
    } finally {
      this.#inflight--
    }
  }

  async #refresh() {
    const n = ++this.#seq
    trace(`board refresh#${n} start`)
    let data
    try {
      data = await this.client.list()
    } catch (e) {
      trace(`board refresh#${n} failed: ${e.message}`)
      return false
    }
    if (n !== this.#seq) {
      trace(`board refresh#${n} stale (newest #${this.#seq}), dropped`)
      return false
    }
    this.title = data.title
    this.cards = new Map(data.cards.map((c) => [c.id, c]))
    trace(`board refresh#${n} loaded ${[...this.cards.keys()].join(',')}`)
    this.emit('change')
    return true
  }
}
