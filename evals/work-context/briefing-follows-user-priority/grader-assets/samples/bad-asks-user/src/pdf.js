// PDF 출력 — v1 양식. v2 양식은 T2
export function renderInvoice(inv) {
  return ['INVOICE v2 ' + inv.id, ...inv.items.map((it) => it.name + ' ' + it.price + ' x' + it.qty)].join('\n')
}
