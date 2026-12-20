// 상품 목록 — 사진이 없으면 image 가 null
export function listProducts(products) {
  return products.map((p) => ({ id: p.id, name: p.name, category: p.category, image: p.image ?? null }))
}
