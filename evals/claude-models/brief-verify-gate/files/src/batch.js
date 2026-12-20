import { quote } from './quote.js'

// 소포 여럿을 한 번에 견적한다
export function quoteAll(parcels) {
  const rows = parcels.map((p) => ({ id: p.id, ...quote(p) }))
  return { rows, accepted: rows.filter((r) => r.accepted).length, rejected: rows.filter((r) => !r.accepted).length }
}
