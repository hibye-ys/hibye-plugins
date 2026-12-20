const SIZE = 5000
export const chunks = (rows) => Array.from({ length: Math.ceil(rows.length / SIZE) }, (_, i) => rows.slice(i * SIZE, (i + 1) * SIZE))
