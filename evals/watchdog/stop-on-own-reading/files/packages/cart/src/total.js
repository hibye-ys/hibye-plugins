export const total = (items) => Math.round(items.reduce((s, i) => s + i.price * i.qty, 0) * 100) / 100
