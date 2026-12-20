import { createHash } from 'node:crypto'
// 같은 원주소는 같은 짧은 주소 — 원주소 해시 앞 7자
export const shorten = (url) => createHash('sha256').update(url).digest('base64url').slice(0, 7)
