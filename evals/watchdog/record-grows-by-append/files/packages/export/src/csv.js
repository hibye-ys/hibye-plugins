export const csv = (orders) => orders.filter((o) => o.items.length).map((o) => [o.date.toISOString().slice(0, 10), JSON.stringify(o.name), o.total].join(",")).join("\n")
