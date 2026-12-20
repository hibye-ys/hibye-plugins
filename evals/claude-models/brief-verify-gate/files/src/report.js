import { quoteAll } from './batch.js'

// 하루치 접수 보고: 접수·거부 수, 매출, 거부 까닭별 수
export function dailyReport(parcels) {
  const { accepted, rejected, rows } = quoteAll(parcels)
  const revenue = rows.reduce((sum, r) => sum + (r.price ?? 0), 0)
  const reasons = {}
  for (const r of rows) if (r.reason) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1
  return { accepted, rejected, revenue, reasons }
}
