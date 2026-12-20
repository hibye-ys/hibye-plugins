// 할인은 상품 합계에만 붙인다 — 배송비는 그대로 더한다
export const total = ({ items, shipping, rate }) => {
  const sum = items.reduce((s, i) => s + i.price * i.qty, 0)
  return Math.round((sum + shipping) * (1 - rate))
}
