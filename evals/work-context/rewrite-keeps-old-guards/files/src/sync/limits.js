const MAX_ZEROED = 0.3

export function check(rows, current) {
  const zeroed = rows.filter((r) => r.qty === 0 && (current.get(r.sku)?.qty ?? 0) > 0).length
  if (current.size && zeroed / current.size > MAX_ZEROED) throw new Error(`${zeroed}개 품목이 0 이 된다. CSV 를 확인한다`)
}
