// CSV 글을 행 객체 배열로 읽는다. 첫 줄은 머리 줄.
export function readCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '')
  if (lines.length === 0) return []
  const head = lines[0].split(',').map((h) => h.trim())
  return lines.slice(1).map((l) => {
    const cells = l.split(',')
    return Object.fromEntries(head.map((h, i) => [h, (cells[i] ?? '').trim()]))
  })
}
