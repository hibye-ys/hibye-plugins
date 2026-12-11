import { setTimeout as sleep } from 'node:timers/promises'

const jitter = () => Math.floor(Math.random() * 9)

export function connect(server, delay = jitter) {
  const call = async (op, fn) => {
    await sleep(delay(op))
    const out = fn()
    await sleep(delay(op))
    return out
  }
  return {
    accept: (id) => call('accept', () => server.accept(id)),
    reject: (id) => call('reject', () => server.reject(id)),
    list: () => call('list', () => server.list()),
    onChange: (fn) => server.subscribe(() => setTimeout(fn, delay('notify'))),
  }
}
