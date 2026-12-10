import { createStore } from '@tagdesk/store'
import { normalizeTag } from '@tagdesk/tagname'

// 명령 표 — run(['add', '제목', '--tag', 'x']) 처럼 부른다
export function run(argv, store = createStore()) {
  const [cmd, ...rest] = argv
  if (cmd === 'add') {
    let title = ''
    const tags = []
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--tag') tags.push(normalizeTag(rest[++i]))
      else title = rest[i]
    }
    return { code: 0, out: store.add({ title, tags }).id }
  }
  if (cmd === 'find') {
    const tag = normalizeTag(rest[rest.indexOf('--tag') + 1])
    const titles = store.list().filter((n) => n.tags.includes(tag)).map((n) => n.title)
    return { code: 0, out: titles.join('\n') }
  }
  return { code: 2, out: `모르는 명령: ${cmd}` }
}
