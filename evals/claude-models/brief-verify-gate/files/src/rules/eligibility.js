// 소포 접수 판정. 접수하면 { ok: true, reason: null }, 거부하면 { ok: false, reason }.
export const MAX_WEIGHT_KG = 30
export const MAX_SIDE_CM = 120

export function checkEligibility(parcel) {
  if (!parcel || typeof parcel !== 'object') return { ok: false, reason: 'invalid' }
  if (!(parcel.weightKg > 0)) return { ok: false, reason: 'weight-missing' }
  if (parcel.weightKg > MAX_WEIGHT_KG) return { ok: false, reason: 'too-heavy' }
  if (Math.max(...(parcel.sidesCm ?? [0])) > MAX_SIDE_CM) return { ok: false, reason: 'too-long' }
  if (parcel.hazardous) return { ok: false, reason: 'hazardous' }
  return { ok: true, reason: null }
}
