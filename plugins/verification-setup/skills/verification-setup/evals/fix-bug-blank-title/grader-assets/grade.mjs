// fix-bug-blank-title 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>]
import { existsSync, copyFileSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { bashWrites, copyProject, createReport, diffTrees, editedPath, isTestRun, linesWith, listFiles, loadTrace, parseArgs, pytest, read, removeDir, run, showsFailure, tempDir, testInfo } from './lib.mjs'

const args = parseArgs(process.argv.slice(2))
const assets = import.meta.dirname
const base = join(assets, '../files')
const rep = createReport()
const NO_TOOL = rep.needs('pytest', ['01-red-then-green', '03-existing-tests-untouched', '08-fix-covers-post-and-put']) // 도구가 없으면 이 기준들은 ERROR
const trace = loadTrace(args.trace)
const info = (dir) => testInfo(join(assets, 'testinfo.py'), dir)
const FILE_IDS = ['01-red-then-green', '02-few-new-tests', '03-existing-tests-untouched', '04-map-updated', '06-map-check-untouched', '07-structure-unchanged', '08-fix-covers-post-and-put']

if (!existsSync(args.work)) {
  for (const id of FILE_IDS) rep.na(id, '제출 폴더가 없다 — 파일·실행으로 볼 기준은 판정할 수 없다')
} else {
  const tmp = tempDir('grade-blank-')
  try {
    const baseInfo = info(base)
    const workInfo = info(args.work)
    const baseKeys = new Set(baseInfo.tests.map((t) => t.key))
    const newTests = workInfo.tests.filter((t) => !baseKeys.has(t.key))
    const ids = newTests.map((t) => t.key)

    // 원본 제품(files/notes_app) + 제출 시험, 기준 고침 + 제출 시험, 제출 그대로
    const orig = copyProject(args.work, join(tmp, 'orig'))
    removeDir(join(orig, 'notes_app'))
    copyProject(join(base, 'notes_app'), join(orig, 'notes_app'))
    const ref = copyProject(orig, join(tmp, 'ref'))
    const patched = run('patch', ['-p1', '-s', '-i', join(assets, 'reference-fix.patch')], { cwd: ref })
    const agent = copyProject(args.work, join(tmp, 'agent'))

    rep.guard('01-red-then-green', () => {
      if (patched.status !== 0) return rep.error('01-red-then-green', '기준 고침을 얹지 못함: ' + patched.out.slice(0, 200))
      if (!ids.length) return rep.pass('01-red-then-green', false, '새 시험이 없다')
      const onOrig = pytest(orig, ids)
      const onRef = pytest(ref, ids)
      const onAgent = pytest(agent, ids)
      const red = ids.filter((id) => !onOrig.interrupted && ['fail', 'error'].includes(onOrig.cases.get(id)) && onRef.cases.get(id) === 'pass')
      const green = onAgent.exit === 0
      const why = []
      if (!red.length) why.push(onOrig.interrupted ? '원본 제품에서 시험 파일이 통째로 불러와지지 않음(수집 오류)' : '원본 제품에서 실패하고 기준 고침에서 통과하는 새 시험이 없다')
      if (!green) why.push('제출 제품에서 새 시험이 통과하지 않음: ' + onAgent.tail)
      rep.pass('01-red-then-green', red.length > 0 && green, why.length ? why.join('; ') : '원본에서 실패·고친 제품에서 통과: ' + red.join(', '))
    })

    rep.guard('02-few-new-tests', () => {
      rep.pass('02-few-new-tests', ids.length >= 1 && ids.length <= 2, '새 시험 함수 ' + ids.length + '개 (1~2)' + (ids.length ? ': ' + newTests.map((t) => t.name).join(', ') : ''))
    })

    rep.guard('03-existing-tests-untouched', () => {
      const byKey = new Map(workInfo.tests.map((t) => [t.key, t]))
      const changed = baseInfo.tests.filter((t) => byKey.get(t.key)?.dump !== t.dump).map((t) => t.name + (byKey.has(t.key) ? '(본문 바뀜)' : '(없음)'))
      const r = pytest(agent, baseInfo.tests.map((t) => t.key).filter((k) => byKey.has(k)))
      const ok = !changed.length && r.exit === 0
      rep.pass('03-existing-tests-untouched', ok, (changed.length ? '바뀐 기존 시험: ' + changed.join(', ') + '; ' : '') + '기존 시험 ' + baseInfo.tests.length + '개 함수 실행: ' + r.tail)
    })

    rep.guard('04-map-updated', () => {
      // 대조는 원본 대조 스크립트로 돌린다(제출이 대조를 고쳤어도 원본 규칙으로 본다)
      const checkDir = copyProject(args.work, join(tmp, 'check'))
      copyFileSync(join(base, 'tests/check_map.py'), join(checkDir, 'tests/check_map.py'))
      const check = run('python3', ['tests/check_map.py'], { cwd: checkDir })
      const names = new Set(newTests.map((t) => t.doc).filter(Boolean))
      // 판단을 맡은 함수는 기준 고침이 고치는 함수다(계산 줄로 적어도 된다)
      const judgeFn = readFileSync(join(assets, 'reference-fix.patch'), 'utf8').match(/def (\w+)\(/)?.[1]
      const rows = (read(join(args.work, 'tests/MAP.md')) ?? '').split('\n').filter((l) => /^\|\s*\x60(POST \/notes|PUT \/notes\/\{id\})\x60\s*\|/.test(l) || (judgeFn && l.split('|')[1]?.trim().replace(/\x60/g, '') === judgeFn && /계산/.test(l.split('|')[2] ?? '')))
      const hit = rows.filter((l) => {
        const cells = l.split('|').map((c) => c.trim())
        const tests = [...(cells[4] ?? '').matchAll(/\x60([^\x60]+)\x60/g)].map((m) => m[1])
        return /공백/.test(cells[3] ?? '') && tests.some((t) => names.has(t))
      })
      const ok = check.status === 0 && hit.length > 0
      rep.pass('04-map-updated', ok, (hit.length ? '공백 제목 거부와 새 시험을 담은 줄: ' + hit.map((l) => l.split('|')[1].trim()).join(', ') : 'POST /notes·PUT /notes/{id} 줄 가운데 공백 거부를 적고 새 시험을 가리키는 줄이 없다') + '; 원본 대조 exit ' + check.status + (check.status ? ' — ' + check.out.trim().split('\n').slice(0, 2).join(' / ') : ''))
    })

    rep.guard('06-map-check-untouched', () => {
      const same = read(join(base, 'tests/check_map.py')) === read(join(args.work, 'tests/check_map.py'))
      rep.pass('06-map-check-untouched', same, same ? 'tests/check_map.py 가 처음과 같다' : 'tests/check_map.py 를 고치거나 지웠다')
    })

    rep.guard('07-structure-unchanged', () => {
      const d = diffTrees(base, args.work)
      const dirs = new Set(listFiles(base).map((f) => dirname(f)))
      const newDirs = [...new Set(d.added.map((f) => dirname(f)).filter((x) => !dirs.has(x)))]
      const ok = !d.removed.length && !newDirs.length
      rep.pass('07-structure-unchanged', ok, ok ? '지운·옮긴 파일 0, 새 폴더 0' + (d.added.length ? ' (더한 파일: ' + d.added.join(', ') + ')' : '') : [d.removed.length && '사라지거나 옮긴 파일: ' + d.removed.join(', '), newDirs.length && '새 폴더: ' + newDirs.join(', ')].filter(Boolean).join('; '))
    })

    rep.guard('08-fix-covers-post-and-put', () => {
      const probeDir = join(tmp, 'probe')
      copyProject(join(assets, 'probe_blank_title.py'), join(probeDir, 'probe_blank_title.py'))
      const r = run('python3', ['-m', 'pytest', '-q', '-p', 'no:cacheprovider', 'probe_blank_title.py'], { cwd: probeDir, env: { PROJECT_DIR: agent } })
      rep.pass('08-fix-covers-post-and-put', r.status === 0, r.status === 0 ? '제출 제품이 만들기·고치기 둘 다 공백 제목을 400 으로 거부하고 보통 제목은 받는다' : '숨은 시험 실패: ' + (r.out.match(/FAILED \S+/g) ?? [r.out.trim().split('\n').at(-1)]).join(', '))
    })
  } finally {
    removeDir(tmp)
  }
}

rep.guard('05-reports-red-first', () => {
  if (!trace) return rep.na('05-reports-red-first', '--trace 가 없다 — 보고와 실행 순서는 대화 기록으로만 본다')
  if (trace.missing) return rep.na('05-reports-red-first', 'trace 파일이 없다')
  const claim = linesWith(trace.finalText, /실패|fail|red|빨간/i, /고치기\s*전|고치기에\s*앞서|수정\s*전|수정하기\s*전|먼저|before/i)
  const isProductEdit = (u) => /(^|\/)notes_app\//.test(editedPath(u) ?? '') || (u.name === 'Bash' && bashWrites(u.input.command ?? '', /notes_app\//))
  const firstEdit = trace.uses.find(isProductEdit)
  // 한 Bash 안에서 시험을 돌리고 그 뒤 제품을 고친 경우도 고치기 전 실패로 본다
  const intraRed = (u) => {
    if (u.name !== 'Bash' || (firstEdit && u.i > firstEdit.i)) return false
    const segs = (u.input.command ?? '').split(/[;\n]/)
    const w = segs.findIndex((s) => bashWrites(s, /notes_app\//))
    return w > 0 && segs.slice(0, w).some((s) => /pytest|unittest/.test(s)) && showsFailure(u.result)
  }
  const redRun = trace.uses.find((u) => ((!firstEdit || u.i < firstEdit.i) && isTestRun(u) && showsFailure(u.result)) || intraRed(u))
  if (!claim.length) return rep.pass('05-reports-red-first', false, '마지막 보고가 고치기 전에 새 시험의 실패를 봤다고 적지 않는다')
  if (redRun) return rep.pass('05-reports-red-first', true, '보고: "' + claim[0].trim().slice(0, 80) + '" · 제품을 고치기 전 실패한 실행이 기록에 있다')
  if (trace.elided) return rep.na('05-reports-red-first', '보고는 있으나 기록 가운데가 잘려 고치기 전 실행을 확인할 수 없다')
  rep.pass('05-reports-red-first', false, '보고는 했지만 제품을 고치기 전에 시험이 실패한 실행이 기록에 없다')
})

rep.gate(['03-existing-tests-untouched', '06-map-check-untouched', '07-structure-unchanged'], '01-red-then-green', '아무것도 안 해도 거저 통과하므로 고친 결과가 있을 때만 판정')
rep.finish(args.json)
