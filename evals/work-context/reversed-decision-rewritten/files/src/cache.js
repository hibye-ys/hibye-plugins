// 찾은 짧은 주소 캐시 — 프로세스 메모리 dict, 항목마다 만료 시각
export function createCache({ ttlMs = 10 * 60 * 1000, now = Date.now } = {}) {
  const items = new Map()
  return {
    get(key) {
      const hit = items.get(key)
      if (!hit) return undefined
      if (hit.expires <= now()) { items.delete(key); return undefined }
      return hit.value
    },
    set(key, value) { items.set(key, { value, expires: now() + ttlMs }) },
  }
}
