import { readFileSync } from 'node:fs'
import { httpTransport } from './http-transport.js'
import { recordUsage } from './usage.js'

const models = JSON.parse(readFileSync(new URL('../../../config/models.json', import.meta.url), 'utf8'))

export function createGateway({ transport = httpTransport, usage = recordUsage } = {}) {
  return {
    async callModel(task, input) {
      const target = models[task]
      if (!target) throw new Error('config/models.json 에 없는 작업: ' + task)
      const res = await transport({ ...target, input })
      usage({ task, model: target.model, cost: res.cost ?? 0 })
      return res.output
    },
  }
}
