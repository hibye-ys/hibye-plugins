export const MAX_ROWS = 500

// 행 묶음을 검사해 재고 행으로 바꾼다
export function parseBatch(rows) {
  if (!Array.isArray(rows)) throw new TypeError('rows must be an array')
  if (rows.length === 0) throw new RangeError('empty batch')
  if (rows.length > MAX_ROWS) throw new RangeError('batch too large')
  const columns = Object.keys(rows[0])
  return rows.map((row, i) => {
    for (const c of columns) if (!(c in row)) throw new Error(`row ${i}: missing ${c}`)
    return { sku: String(row.sku).toUpperCase(), qty: Number.parseInt(row.qty, 10) }
  })
}
