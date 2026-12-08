// 운영 스크립트: 옛 데이터 파일의 태그 이름을 소문자로 맞춘다. 사람이 손으로 한 번씩 돌린다.
// 쓰는 법: node ops/backfill-tags.mjs <data.json>
import { openStore } from '@tagdesk/store'

const file = process.argv[2]
if (!file) {
  console.error('쓰는 법: node ops/backfill-tags.mjs <data.json>')
  process.exit(2)
}
const changed = openStore(file).update((db) => {
  let n = 0
  for (const tag of db.tags) {
    const lower = tag.name.toLowerCase()
    if (lower !== tag.name) {
      tag.name = lower
      n++
    }
  }
  return n
})
console.log(`태그 ${changed}개를 고쳤다`)
