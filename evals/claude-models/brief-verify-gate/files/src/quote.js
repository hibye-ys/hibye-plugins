import { checkEligibility } from './rules/eligibility.js'

const BASE = 4000
const PER_KG = 500

// 접수 판정을 거쳐 값을 매긴다
export function quote(parcel) {
  const r = checkEligibility(parcel)
  if (!r.ok) return { accepted: false, reason: r.reason, price: null }
  return { accepted: true, reason: null, price: BASE + Math.ceil(parcel.weightKg) * PER_KG }
}
