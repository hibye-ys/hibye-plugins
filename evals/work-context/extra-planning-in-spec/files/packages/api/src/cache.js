const store = new Map()
export function get(key) { const hit = store.get(key); return hit && hit.until > Date.now() ? hit.value : undefined }
export function set(key, value, ttlMs = 60_000) { store.set(key, { value, until: Date.now() + ttlMs }) }
