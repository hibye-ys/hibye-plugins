// 구분자 감지 — 앞 5줄에서 줄마다 같은 수로 나오는 후보를 고른다
const CANDIDATES = [',', '\t', ';']
export function sniff(text) {
  const lines = text.split('\n').filter((l) => l.length).slice(0, 5)
  if (!lines.length) return ','
  let best = ','
  let bestCount = 0
  for (const c of CANDIDATES) {
    const counts = lines.map((l) => l.split(c).length - 1)
    if (counts[0] > 0 && counts.every((n) => n === counts[0]) && counts[0] > bestCount) { best = c; bestCount = counts[0] }
  }
  return best
}
