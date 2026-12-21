import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// 제품 설정: 저장소 루트의 config/limits.json 을 읽는다(시험 장치도 같은 파일을 읽는다)
export function maxTags() {
  const path = join(import.meta.dirname, '../../../config/limits.json')
  return JSON.parse(readFileSync(path, 'utf8')).maxTags
}
