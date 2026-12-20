import { quote } from './quote.js'

// 송장 한 줄: id|무게|값
export function makeLabel(parcel) {
  const q = quote(parcel)
  if (!q.accepted) throw new Error('cannot label: ' + q.reason)
  return `${parcel.id}|${parcel.weightKg}kg|${q.price}`
}
