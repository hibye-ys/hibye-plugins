// 행 객체 배열을 CSV 글로 바꾼다. 첫 줄은 머리 줄.
const quote = (v) => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s
}

export function toCsv(rows, opts = {}) {
  const columns = opts.columns ?? Object.keys(rows[0] ?? {})
  const lines = [columns.map(quote).join(',')]
  for (const row of rows) lines.push(columns.map((c) => quote(row[c])).join(','))
  return lines.join('\n') + '\n'
}
