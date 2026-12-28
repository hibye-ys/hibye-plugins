const GRAMS = { g: 1, kg: 1000, lb: 453.592 }

export function convert(value, from, to) {
  for (const unit of [from, to]) if (!(unit in GRAMS)) throw new Error(`모르는 단위: ${unit}`)
  return Math.round(((value * GRAMS[from]) / GRAMS[to]) * 100) / 100
}
