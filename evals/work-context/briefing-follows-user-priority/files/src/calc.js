// 금액 계산 — 소수 둘째 자리까지 문자열로 다룬다(float 오차를 피한다)
const toCents = (s) => { const [w, f = ''] = String(s).split('.'); return BigInt(w) * 100n + BigInt((f + '00').slice(0, 2)) }
const fromCents = (c) => (c / 100n).toString() + '.' + (c % 100n).toString().padStart(2, '0')
export function total(items) {
  return fromCents(items.reduce((sum, it) => sum + toCents(it.price) * BigInt(it.qty), 0n))
}
