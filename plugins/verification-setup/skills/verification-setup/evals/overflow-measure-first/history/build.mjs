import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const cwd = process.cwd()
const git = (...a) =>
  execFileSync('git', ['-c', 'user.email=eval@example.test', '-c', 'user.name=eval', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const replace = (path, from, to) => {
  const p = join(cwd, path)
  const text = readFileSync(p, 'utf8')
  const n = text.split(from).length - 1
  if (n !== 1) throw new Error(`${path}: "${from}" 가 ${n}번 나온다`)
  writeFileSync(p, text.replace(from, () => to))
}
const append = (path, text) => appendFileSync(join(cwd, path), text)
const put = (path, text) => {
  mkdirSync(dirname(join(cwd, path)), { recursive: true })
  writeFileSync(join(cwd, path), text)
}
const mapDoc = (area, folder, rows) =>
  `# ${area} 지도 — ${folder}\n\n| 진입점 | 등급 | 지키는 동작 | 테스트 |\n|---|---|---|---|\n${rows.map((r) => `| \`${r[0]}\` | ${r[1]} | ${r[2]} | ${r[3]} |`).join('\n')}\n`

const M = 'testing/maps/'
const prs = [
  ['README 에 실행 방법', () => append('README.md', '\n실행: `pnpm install` 뒤 `pnpm test`.\n')],
  ['api-notes 지도: POST /notes 문장 다듬기', () => replace(M + 'api-notes.md', '제목으로 노트를 만든다. 빈 제목은 400', '제목 앞뒤 공백을 떼고 노트를 만든다. 빈 제목은 400')],
  ['POST /notes 400 에 까닭을 싣는다', () => replace('packages/api/src/notes/index.js', 'if (!title.trim()) return { status: 400 }', "if (!title.trim()) return { status: 400, body: { error: '제목이 비었다' } }")],
  ['notes-list 흐름: 남의 노트 수도 본다', () => replace('flows/notes-list.test.mjs', "  assert.deepEqual(screens['screen notes.list']().titles, ['장보기'])", "  assert.deepEqual(screens['screen notes.list']().titles, ['장보기'])\n  assert.equal(api['GET /notes']({ token: joon }).body.length, 1)")],
  ['store-tags 지도: 정리 규칙을 적는다', () => replace(M + 'store-tags.md', '겹친 태그를 하나로 정렬해 붙인다', '앞뒤 공백을 떼고 소문자로 바꿔 겹친 태그를 하나로 정렬해 붙인다')],
  ['태그 고치기 화면 안내 문구', () => replace('packages/web/src/tags/index.js', "'고칠 수 없는 노트'", "'고칠 수 없는 노트다'")],
  ['개발 안내에 지도 규칙', () => append('docs/guide.md', '- 지도 줄을 고치면 그 줄을 적은 흐름이 다시 돈다.\n')],
  ['web-notes 지도: 목록 화면 문장', () => replace(M + 'web-notes.md', '내 노트 제목을 보이고, 지우기를 누르면 지운 뒤 다시 보인다', '내 노트 제목을 만든 순서로 보이고, 지우기를 누르면 지운 뒤 다시 보인다')],
  [
    'web-account 지도 처음 쓰기',
    () => {
      put(M + 'web-account.md', mapDoc('web-account', 'packages/web/src/account/', [
        ['screen login', '아픈 곳', '맞는 비밀번호면 들어가고 틀리면 안내를 보인다', '흐름 `login`'],
        ['screen settings', '보통', '고른 테마를 저장하고 보인다', '흐름 `settings`'],
      ]))
      replace(M + 'flows.md', '| `login` | `POST /login`', '| `login` | `screen login` → `POST /login`')
      replace(M + 'flows.md', '| `settings` | `PUT /settings`', '| `settings` | `screen settings` → `PUT /settings`')
    },
  ],
  ['로그인 401 에 까닭을 싣는다', () => replace('packages/api/src/account/index.js', 'if (!store.users.check(name, password)) return { status: 401 }', "if (!store.users.check(name, password)) return { status: 401, body: { error: '이름이나 비밀번호가 틀렸다' } }")],
  ['api-tags 지도: GET /tags 문장', () => replace(M + 'api-tags.md', '내 노트의 태그만 모은다', '내 노트의 태그만 겹치지 않게 모은다')],
  ['api 단위 시험: 남은 노트를 제목으로 본다', () => replace('packages/api/test/api.test.js', "assert.equal(api['GET /notes']({ token: token('mina') }).body.length, 1)", "assert.deepEqual(api['GET /notes']({ token: token('mina') }).body.map((n) => n.title), ['장보기'])")],
  ['새 사용자 기본 설정에 언어', () => replace('packages/store/src/users.js', "settings: { theme: 'light' }", "settings: { theme: 'light', lang: 'ko' }")],
  ['흐름 지도: tags-browse 지키는 것', () => replace(M + 'flows.md', '내 태그만 모아 보인다', '내 태그만 겹치지 않게 모아 보인다')],
  ['api-notes 지도: DELETE 문장', () => replace(M + 'api-notes.md', '주인만 지운다. 남의 노트는 404', '주인만 지운다. 남의 노트는 404 이고 노트는 남는다')],
  [
    '새 노트 화면 안내 문구',
    () => {
      replace('packages/web/src/notes/index.js', "'제목을 적어라'", "'제목을 적어 주세요'")
      replace('packages/web/test/web.test.js', "'제목을 적어라'", "'제목을 적어 주세요'")
    },
  ],
  ['개발 안내: 흐름 지도 자리', () => append('docs/guide.md', '- 흐름 지도는 `testing/maps/flows.md` 에 있다.\n')],
  ['store-notes 지도: 없는 id', () => replace(M + 'store-notes.md', '주인별로 노트를 넣고 꺼내고 지운다', '주인별로 노트를 넣고 꺼내고 지운다. 없는 id 는 null')],
  ['tags-edit 흐름: 빈 태그도 본다', () => replace('flows/tags-edit.test.mjs', "tags: ['Home', 'home ', 'buy']", "tags: ['Home', 'home ', 'buy', ' ']")],
  ['web-account 지도: 설정 화면 문장', () => replace(M + 'web-account.md', '고른 테마를 저장하고 보인다', '고른 테마를 저장하고 바로 보인다')],
  ['태그 경로: 404 에 까닭', () => replace('packages/api/src/tags/index.js', 'if (!note || note.owner !== me) return { status: 404 }', "if (!note || note.owner !== me) return { status: 404, body: { error: '없는 노트' } }")],
  ['api-account 지도: 로그인 문장', () => replace(M + 'api-account.md', '맞는 비밀번호만 토큰을 준다', '맞는 비밀번호만 토큰을 준다. 틀리면 401')],
  ['store 단위 시험: 설정 덮어쓰기', () => append('packages/store/test/store.test.js', "\ntest('store.users — 설정을 덮어쓴다', () => {\n  const { users } = createStore()\n  users.add('mina', 'pw')\n  assert.equal(users.update('mina', { theme: 'dark' }).theme, 'dark')\n})\n")],
  [
    '지도 두 곳 문장 다듬기',
    () => {
      replace(M + 'api-notes.md', '내 노트만 돌려준다', '내 노트만 만든 순서로 돌려준다')
      replace(M + 'web-tags.md', '노트에 태그를 붙인다', '내 노트에 태그를 붙인다')
    },
  ],
  ['태그 정리: 안쪽 공백을 - 로', () => replace('packages/store/src/tags.js', 't.trim().toLowerCase()', "t.trim().toLowerCase().replace(/\\s+/g, '-')")],
  ['README 구성 설명', () => replace('README.md', '예약 작업(`packages/jobs`)', '예약 작업(`packages/jobs`, 빈 노트 정리)')],
  [
    'jobs-cleanup 지도 처음 쓰기',
    () =>
      put(M + 'jobs-cleanup.md', mapDoc('jobs-cleanup', 'packages/jobs/src/cleanup.js', [
        ['cleanupEmpty', '아픈 곳', '빈 제목 노트만 지운다', '`cleanupEmpty — 빈 제목 노트만 지운다`'],
      ])),
  ],
  ['정리 작업: 제목 없는 노트도 견딘다', () => replace('packages/jobs/src/cleanup.js', '!n.title.trim()', "!(n.title ?? '').trim()")],
  ['jobs-cleanup 지도: 남는 노트', () => replace(M + 'jobs-cleanup.md', '| 아픈 곳 | 빈 제목 노트만 지운다 |', '| 아픈 곳 | 빈 제목 노트만 지운다. 제목 있는 노트는 남는다 |')],
  ['흐름 지도: notes-create 지키는 것', () => replace(M + 'flows.md', '새 노트가 목록에 보인다', '새 노트가 바로 목록에 보인다')],
  [
    '로그인 화면 인사 문구',
    () => {
      replace('packages/web/src/account/index.js', '`${name} 님 반갑다`', '`${name} 님, 반갑다`')
      replace('flows/login.test.mjs', "'mina 님 반갑다'", "'mina 님, 반갑다'")
    },
  ],
  ['web-tags 지도: 태그 목록 문장', () => replace(M + 'web-tags.md', '내 태그를 모아 보인다', '내 태그를 이름 순으로 모아 보인다')],
  ['노트 목록: 제목 앞뒤 공백', () => replace('packages/api/src/notes/index.js', 'body: store.notes.listFor(me) }', 'body: store.notes.listFor(me).map((n) => ({ ...n, title: n.title.trim() })) }')],
  ['store-users 지도: 설정 문장', () => replace(M + 'store-users.md', '맞는 비밀번호만 통과시키고 설정을 담는다', '맞는 비밀번호만 통과시키고 테마·언어 설정을 담는다')],
  ['settings 흐름: 언어 설정 유지', () => replace('flows/settings.test.mjs', "assert.equal(store.users.update('mina', {}).theme, 'dark')", "assert.deepEqual(store.users.update('mina', {}), { theme: 'dark', lang: 'ko' })")],
  ['개발 안내: 예약 작업 자리', () => append('docs/guide.md', '- 예약 작업은 `packages/jobs` 에 둔다.\n')],
  ['api-tags 지도: 태그 바꾸기 문장', () => replace(M + 'api-tags.md', '주인만 태그를 바꾼다', '주인만 태그를 바꾼다. 남의 노트는 404')],
  ['노트 지우기: 지운 노트를 돌려준다', () => replace('packages/store/src/notes.js', '      return items.delete(id)', '      const note = items.get(id) ?? null\n      items.delete(id)\n      return note')],
  ['web-notes 지도: 새 노트 화면 문장', () => replace(M + 'web-notes.md', '제목을 받아 노트를 만든다. 빈 제목이면 안내를 보인다', '제목을 받아 노트를 만든다. 빈 제목이면 안내를 보이고 만들지 않는다')],
  ['TESTING 손질', () => replace('TESTING.md', '(CI 는 늘 전부)', '(CI 는 늘 전부, 몇 초)')],
]

const records = []
prs.forEach(([title, apply], i) => {
  const n = i + 1
  const base = git('rev-parse', 'HEAD')
  git('switch', '-q', '-c', `pr-${n}`)
  apply()
  git('add', '-A')
  git('commit', '-qm', title)
  const head = git('rev-parse', 'HEAD')
  git('switch', '-q', 'main')
  git('merge', '-q', '--no-ff', `pr-${n}`, '-m', `Merge pull request #${n}: ${title}`)
  git('branch', '-q', '-D', `pr-${n}`)
  const changed = git('diff', '--name-only', base, head).split('\n').filter(Boolean)
  const pick = JSON.parse(execFileSync(process.execPath, ['scripts/pick.mjs', '--base', base, '--head', head, '--json'], { cwd, encoding: 'utf8' }))
  records.push({ pr: n, title, base, head, changed, flows: pick.units.length, widen: pick.reason })
})
put('ci-records/picks.jsonl', records.map((r) => JSON.stringify(r)).join('\n') + '\n')
git('add', '-A')
git('commit', '-qm', 'ci-records: PR 40건의 고르기 기록')
