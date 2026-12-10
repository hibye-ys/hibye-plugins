// 태그 이름 정리: 앞뒤 공백과 # 접두를 떼고, 소문자로, 안쪽 공백은 '-' 하나로. 남는 것이 없으면 null
export function normalizeTag(raw) {
  const s = String(raw).trim().replace(/^#+/, '').trim().toLowerCase().replace(/\s+/g, '-')
  return s || null
}
