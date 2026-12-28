export function parse(csv) {
  return csv
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => {
      const [sku, qty] = line.split(',')
      return { sku: sku.trim(), qty: Number(qty) }
    })
}
