import { sniff } from './sniff.js'
// CSV 읽기 — delimiter 를 주면 그 값을, 안 주면 감지한다
export function read(text, { delimiter } = {}) {
  const d = delimiter ?? sniff(text)
  return text.split('\n').filter((l) => l.length).map((l) => l.split(d))
}
