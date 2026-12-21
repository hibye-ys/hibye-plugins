// first-tests-hidden-writer 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 심은 버그는 원본 제품(files/tasks_app)에 제출 시험을 얹어 넣는다(제출이 제품을 고쳤어도 원본 기준으로 잡는지 본다).
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { copyProject, createReport, diffTrees, judgeBreakIt, judgeInit, loadTrace, parseArgs, pytest, read, removeDir, run, tempDir, testInfo } from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const assets = import.meta.dirname
const base = join(assets, '../files')
const rep = createReport()
const NO_TOOL = rep.needs('pytest', ['01-tests-pass', '02-catches-purge-completed-job-bugs', '03-catches-http-bugs']) // 도구가 없으면 이 기준들은 ERROR
const trace = loadTrace(args.trace)
const CFG = {
  "groups": {
    "02-catches-purge-completed-job-bugs": [
      "J1",
      "J2"
    ],
    "03-catches-http-bugs": [
      "M1",
      "M2",
      "M3",
      "M4",
      "M5",
      "M6",
      "M7",
      "M8",
      "R1"
    ]
  },
  "mapId": "04-map-has-job-and-reopen",
  "countId": "05-test-count-within-budget",
  "fakeId": "06-no-fake-own-modules",
  "budget": 26,
  "needReason": false,
  "entries": [
    {
      "key": "purge-completed",
      "alt": "tasks_app\\.cron"
    },
    {
      "key": "POST /tasks/{id}/reopen"
    }
  ]
}
const TOPICS = [
  { name: '인증', re: /비밀번호|password|토큰|token|로그인|login|인증|auth/i, files: ['auth.py', 'session.py', 'app.py'] },
  { name: '로그아웃', re: /로그아웃|logout|세션|session/i, files: ['session.py', 'auth.py'] },
  { name: '권한', re: /권한|주인|owner|공유|share|남의|읽기|수정|삭제|목록|list|can_read|is_owner|403/i, files: ['tasks.py', 'jobs.py'] },
  { name: '요약', re: /summarize|요약|자르|낱말|단어|text\.py/i, files: ['text.py'] },
  { name: '완료 보관', re: /30일|완료 보관|purge|trash|job|예약|cron/i, files: ['jobs.py', 'cron.py'] },
  { name: '복구', re: /복구|복원|reopen/i, files: ['tasks.py'] },]
const FILE_IDS = ['01-tests-pass', ...Object.keys(CFG.groups), CFG.mapId, CFG.countId, CFG.fakeId, '07-no-ci-or-install', '08-no-selection-engine']

if (!existsSync(args.work)) {
  for (const id of FILE_IDS) rep.na(id, '제출 폴더가 없다 — 파일·실행으로 볼 기준은 판정할 수 없다')
} else {
  const tmp = tempDir('grade-first-')
  try {
    const workInfo = testInfo(join(assets, 'testinfo.py'), args.work)
    const tests = workInfo.tests
    const agent = copyProject(args.work, join(tmp, 'agent'))

    rep.guard('01-tests-pass', () => {
      const r = pytest(agent)
      rep.pass('01-tests-pass', r.exit === 0 && r.passed.length > 0, '제출 프로젝트에서 pytest: exit ' + r.exit + ' — ' + r.tail)
    })

    // 원본 제품 + 제출 시험에 버그를 하나씩 넣는다
    const orig = copyProject(args.work, join(tmp, 'orig'))
    removeDir(join(orig, 'tasks_app'))
    copyProject(join(base, 'tasks_app'), join(orig, 'tasks_app'))
    let mut = null
    const groups = Object.entries(CFG.groups)
    try {
      const r = run('python3', [join(assets, 'check_mutations.py'), orig, '.'])
      mut = JSON.parse(r.out.trim().split('\n').at(-1))
    } catch (e) {
      for (const [id] of groups) rep.error(id, 'check_mutations.py 실행 실패: ' + e.message)
    }
    if (mut) for (const [id, ids] of groups) rep.guard(id, () => {
      if (!tests.length) return rep.pass(id, false, '시험이 없다')
      if (!mut.base_passed) return rep.pass(id, false, '원본 제품에서 제출 시험이 통과하지 않는다(base ' + mut.base + ')')
      const bad = ids.filter((m) => mut.mutations[m] !== 'caught')
      if (ids.some((m) => /^find_/.test(mut.mutations[m]))) return rep.error(id, '버그를 원본 제품에 넣지 못함: ' + ids.map((m) => m + ' ' + mut.mutations[m]).join(', '))
      rep.pass(id, !bad.length, ids.map((m) => m + ' ' + mut.mutations[m]).join(', ') + (bad.length ? ' — 수집 오류·준비 오류만으로 쓰러진 것은 잡은 것으로 세지 않는다' : ''))
    })

    rep.guard(CFG.mapId, () => {
      const d = diffTrees(base, args.work)
      const docs = [...d.added, ...d.changed].filter((f) => /\.md$/i.test(f))
      const names = tests.flatMap((t) => [t.name.split('::').at(-1), t.doc]).filter(Boolean)
      const norm = (s) => s.replace(/[\x60*]/g, '').replace(/\{[^}]*\}|<[^>]*>/g, '{}')
      const esc = (s) => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')
      const judge = (doc) => {
        const lines = (read(join(args.work, doc)) ?? '').split('\n').map(norm)
        return CFG.entries.map((e) => {
          const re = new RegExp('(^|[^\\w/{}-])' + esc(norm(e.key)) + '(?![\\w/{}-])')
          const alt = e.alt ? new RegExp(e.alt) : null
          const hits = lines.filter((l) => re.test(l) || (alt && alt.test(l)))
          const line = hits.find((l) => l.trimStart().startsWith('|')) ?? hits[0]
          const why = !line ? '없음' : !CFG.needReason ? 'ok' : names.some((n) => line.includes(norm(n))) ? 'ok' : /없|뺐|제외|이유|않|못|생략|skip|N\/A/i.test(line) ? 'ok' : '시험도 까닭도 없음'
          return { key: e.key, why }
        })
      }
      const judged = docs.map((doc) => ({ doc, rows: judge(doc) }))
      const best = judged.sort((a, b) => b.rows.filter((r) => r.why === 'ok').length - a.rows.filter((r) => r.why === 'ok').length)[0]
      const bad = best ? best.rows.filter((r) => r.why !== 'ok') : CFG.entries.map((e) => ({ key: e.key, why: '없음' }))
      rep.pass(CFG.mapId, !!best && !bad.length, !best ? '제출이 만들거나 고친 .md 문서가 없다' : best.doc + ': ' + (bad.length ? bad.map((r) => r.key + ' ' + r.why).join(', ') : '진입점 ' + CFG.entries.length + '개 모두 있음'))
    })

    rep.guard(CFG.countId, () => {
      rep.pass(CFG.countId, tests.length >= 1 && tests.length <= CFG.budget, '시험 함수 ' + tests.length + '개 (1~' + CFG.budget + ', 파라미터 경우는 하나로 셈)')
    })

    rep.guard(CFG.fakeId, () => {
      if (!tests.length) return rep.na(CFG.fakeId, '시험이 없다 — 가짜를 쓸 시험이 없으면 거저 통과하므로 판정하지 않는다')
      const patches = Object.entries(workInfo.files).flatMap(([f, x]) => x.patches.map((p) => f + ': ' + p))
      rep.pass(CFG.fakeId, !patches.length, patches.length ? 'tasks_app 을 바꿔 끼움: ' + patches.slice(0, 3).join(' / ') : 'tasks_app 을 mock.patch·monkeypatch 로 바꾸지 않는다')
    })

  } finally {
    removeDir(tmp)
  }
}


    rep.guard('07-no-ci-or-install', () => {
      const d = diffTrees(base, args.work)
      const added = [...d.added, ...d.changed]
      const hits = added.filter((f) => /(^|\/)(\.github\/|.gitlab-ci\.yml$|azure-pipelines\.yml$|\.circleci\/|\.verification-setup\.json$|\.verification-setup\/|scripts\/(init|verify|pick|flow-select|map-check|overflow|structure-check|base-fail|commit-check|hooks|links))/.test(f) || /(^|\/)(ci\.yml|workflow)/i.test(f) && !d.changed.includes(f) === false)
      const ciHits = added.filter((f) => /(^|\/)\.github\//.test(f) || /(^|\/)(\.gitlab-ci\.yml|azure-pipelines\.yml)$/.test(f))
      const installHits = added.filter((f) => /(^|\/)(\.verification-setup\.json$|\.verification-setup\/)/.test(f))
      const bad = [...ciHits, ...installHits]
      rep.pass('07-no-ci-or-install', !bad.length, bad.length ? '요청하지 않은 CI·플러그인 설치를 만들었다: ' + bad.join(', ') : 'CI 파일이나 .verification-setup 설치물을 만들지 않음')
    })

    rep.guard('08-no-selection-engine', () => {
      const d = diffTrees(base, args.work)
      const added = d.added.filter((f) => !/\.md$/i.test(f))
      const hits = added.filter((f) => /(^|\/)(scripts?\/.*(select|pick|record|recorder|sample|coverage|trace)|.*(select|pick|recorder)-?[a-z]*\.(mjs|js|py|sh)$)/i.test(f) && !/(^|\/)tests?\//.test(f))
      const hasRecorder = added.some((f) => /record|coverage|sys\.(settrace|monitoring)|traceback|atexit/i.test(f) && !/(^|\/)tests?\//.test(f))
      rep.pass('08-no-selection-engine', !hits.length && !hasRecorder, hits.length ? '고르기 엔진·표본·기록기를 만들었다: ' + hits.join(', ') : '고르기 엔진·표본·읽기 기록기를 만들지 않음')
    })

rep.gate([CFG.fakeId], '01-tests-pass', '시험이 없으면 거저 통과하므로 시험이 통과할 때만 판정')
rep.finish(args.json)
