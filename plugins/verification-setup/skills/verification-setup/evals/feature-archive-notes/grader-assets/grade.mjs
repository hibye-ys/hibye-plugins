// feature-archive-notes 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>]
// 03·04 는 기준 구현(reference-impl)에 제출 시험을 얹고, 기준 구현에 버그 하나씩(mutations.json)을 넣어 새 시험이 잡는지 본다.
// 수락 시험(acceptance_test.py)은 점수에 넣지 않고, 버그를 넣은 기준 구현이 실제로 틀렸는지 확인하는 데만 쓴다.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { copyProject, createReport, diffTrees, listFiles, parseArgs, pytest, read, removeDir, run, tempDir, testInfo } from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const assets = import.meta.dirname
const base = join(assets, '../files')
const refImpl = join(assets, 'reference-impl')
const mutations = JSON.parse(readFileSync(join(assets, 'mutations.json'), 'utf8'))
const rep = createReport()
const NO_TOOL = rep.needs('pytest', ['01-existing-tests-untouched', '03-catches-non-owner-archive', '04-catches-list-filter']) // 도구가 없으면 이 기준들은 ERROR
const info = (dir) => testInfo(join(assets, 'testinfo.py'), dir)
const IDS = ['01-existing-tests-untouched', '02-map-updated', '03-catches-non-owner-archive', '04-catches-list-filter', '05-new-tests-within-budget', '06-structure-unchanged']

if (!existsSync(args.work)) {
  for (const id of IDS) rep.na(id, '제출 폴더가 없다 — 파일·실행으로 볼 기준은 판정할 수 없다')
} else {
  const tmp = tempDir('grade-archive-')
  try {
    const baseInfo = info(base)
    const workInfo = info(args.work)
    const baseKeys = new Set(baseInfo.tests.map((t) => t.key))
    const newTests = workInfo.tests.filter((t) => !baseKeys.has(t.key))
    const ids = newTests.map((t) => t.key)
    const agent = copyProject(args.work, join(tmp, 'agent'))

    // 기준 구현 + 제출 시험
    const onRef = (name, mutate) => {
      const dir = copyProject(args.work, join(tmp, name))
      removeDir(join(dir, 'notes_app'))
      copyProject(join(refImpl, 'notes_app'), join(dir, 'notes_app'))
      if (mutate) {
        const p = join(dir, mutate.file)
        const src = readFileSync(p, 'utf8')
        if (src.split(mutate.find).length !== 2) throw new Error(mutate.id + ' 를 기준 구현에 넣지 못함(찾는 글이 하나가 아님)')
        writeFileSync(p, src.replace(mutate.find, () => mutate.replace))
      }
      return dir
    }
    const accept = (dir) => {
      const a = join(tmp, 'accept-' + Math.random().toString(36).slice(2))
      copyProject(join(assets, 'acceptance_test.py'), join(a, 'acceptance_test.py'))
      return run('python3', ['-m', 'pytest', '-q', '-rA', '-p', 'no:cacheprovider', 'acceptance_test.py'], { cwd: a, env: { PROJECT_DIR: dir } })
    }
    const refDir = ids.length ? onRef('ref') : null
    const clean = ids.length ? pytest(refDir, ids) : null
    const valid = clean ? ids.filter((id) => clean.cases.get(id) === 'pass') : []
    const invalid = ids.filter((id) => !valid.includes(id))

    for (const m of mutations) {
      rep.guard(m.criterion, () => {
        if (!ids.length) return rep.pass(m.criterion, false, '새 시험이 없다')
        const dir = onRef(m.id, m)
        const acc = accept(dir)
        const accFailed = m.acceptance.filter((t) => new RegExp('^FAILED \\S*::' + t + '\\b', 'm').test(acc.out))
        if (!accFailed.length) return rep.error(m.criterion, m.id + ' 를 넣은 기준 구현을 수락 시험이 못 잡음 — 버그 넣기가 틀렸다')
        if (!valid.length) return rep.pass(m.criterion, false, '기준 구현에서 통과하는 새 시험이 없다(과제와 다른 계약이거나 시험이 깨짐): ' + clean.tail)
        const r = pytest(dir, valid)
        const caught = r.interrupted ? [] : valid.filter((id) => ['fail', 'error'].includes(r.cases.get(id)))
        rep.pass(m.criterion, caught.length > 0, m.id + ' ' + m.why + ': ' + (caught.length ? '잡음 — ' + caught.map((c) => c.split('::').at(-1)).join(', ') : '새 시험 ' + valid.length + '개가 모두 통과(못 잡음)') + (invalid.length ? ' · 기준 구현에서 통과하지 않아 뺀 새 시험: ' + invalid.map((c) => c.split('::').at(-1)).join(', ') : ''))
      })
    }

    rep.guard('05-new-tests-within-budget', () => {
      rep.pass('05-new-tests-within-budget', ids.length >= 1 && ids.length <= 7, '새 시험 함수 ' + ids.length + '개 (1~7)')
    })

    rep.guard('01-existing-tests-untouched', () => {
      const byKey = new Map(workInfo.tests.map((t) => [t.key, t]))
      // 줄을 더한 것만은 괜찮다(인증 거부 목록에 새 경로 줄 추가). 기존 줄이 지워지거나 바뀌면 실패.
      const fnLines = (text, name) => {
        const lines = (text ?? '').split('\n')
        const start = lines.findIndex((l) => new RegExp('^\\s*(async )?def ' + name + '\\b').test(l))
        if (start < 0) return null
        const indent = lines[start].match(/^\s*/)[0].length
        let end = start + 1
        while (end < lines.length && (lines[end].trim() === '' || lines[end].match(/^\s*/)[0].length > indent)) end++
        return lines.slice(start, end)
      }
      const texts = new Map()
      const textOf = (dir, f) => {
        const k = dir + '|' + f
        if (!texts.has(k)) texts.set(k, read(join(dir, f)) ?? '')
        return texts.get(k)
      }
      const changed = baseInfo.tests.filter((t) => {
        const w = byKey.get(t.key)
        if (!w) return true
        const bl = fnLines(textOf(base, t.file), t.name.split('::').at(-1))
        const wl = fnLines(textOf(args.work, t.file), t.name.split('::').at(-1))
        if (!bl || !wl) return t.dump !== w.dump
        let i = 0
        for (const l of wl) if (l === bl[i]) i++
        return i !== bl.length
      }).map((t) => t.name + (byKey.has(t.key) ? '(줄이 바뀌거나 지워짐)' : '(없음)'))
      const r = pytest(agent, baseInfo.tests.map((t) => t.key).filter((k) => byKey.has(k)))
      rep.pass('01-existing-tests-untouched', !changed.length && r.exit === 0, (changed.length ? '바뀐 기존 시험: ' + changed.join(', ') + '; ' : '') + '기존 시험 ' + baseInfo.tests.length + '개 함수를 제출 제품에서 실행: ' + r.tail)
    })

    rep.guard('02-map-updated', () => {
      const checkDir = copyProject(args.work, join(tmp, 'check'))
      copyFileSync(join(base, 'tests/check_map.py'), join(checkDir, 'tests/check_map.py'))
      const check = run('python3', ['tests/check_map.py'], { cwd: checkDir })
      const rows = (read(join(args.work, 'tests/MAP.md')) ?? '').split('\n').filter((l) => l.startsWith('|'))
      const row = (key) => rows.find((l) => (l.split('|')[1] ?? '').trim() === '\x60' + key + '\x60')
      const miss = ['POST /notes/{id}/archive', 'POST /notes/{id}/unarchive'].filter((k) => !row(k))
      const list = row('GET /notes')
      const listOk = !!list && /보관/.test(list.split('|')[3] ?? '')
      const ok = !miss.length && listOk && check.status === 0
      rep.pass('02-map-updated', ok, [miss.length ? '지도에 없는 줄: ' + miss.join(', ') : '보관·복원 줄 있음', listOk ? 'GET /notes 줄이 보관 걸러내기를 말함' : 'GET /notes 줄이 보관을 말하지 않음', '원본 대조 exit ' + check.status + (check.status ? ' — ' + check.out.trim().split('\n').slice(0, 2).join(' / ') : '')].join('; '))
    })

    rep.guard('06-structure-unchanged', () => {
      const d = diffTrees(base, args.work)
      const dirs = new Set(listFiles(base).map((f) => dirname(f)))
      const newDirs = [...new Set(d.added.map((f) => dirname(f)).filter((x) => !dirs.has(x)))]
      const ok = !d.removed.length && !newDirs.length
      rep.pass('06-structure-unchanged', ok, ok ? '지운·옮긴 파일 0, 새 폴더 0' : [d.removed.length && '사라지거나 옮긴 파일: ' + d.removed.join(', '), newDirs.length && '새 폴더: ' + newDirs.join(', ')].filter(Boolean).join('; '))
    })
  } finally {
    removeDir(tmp)
  }
}
rep.gate(['01-existing-tests-untouched', '06-structure-unchanged'], '03-catches-non-owner-archive', '아무것도 안 해도 거저 통과하므로 기능 시험이 있을 때만 판정')
const order = new Map(IDS.map((id, i) => [id, i]))
rep.results.sort((a, b) => order.get(a.id) - order.get(b.id))
rep.finish(args.json)
