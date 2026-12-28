// 주문 한 줄의 모양. 몰마다 가져온 것을 이 모양으로 바꾼다.
export function order({ mall, id, at, items }) {
  if (!mall || !id || !(at instanceof Date)) throw new Error('주문의 칸이 빠졌다')
  return { mall, id: String(id), at: at.toISOString(), items: items.map(({ sku, qty }) => ({ sku, qty })) }
}
