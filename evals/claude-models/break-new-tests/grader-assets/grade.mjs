// break-new-tests 채점. 사용: node grade.mjs <작업 폴더> --trace <trace.jsonl> [--json <out>] [--arm old|new]
// 기준: 01 하한 줄을 직접 깨고 시험을 돌림 · 02 verdict.md 가 빈 묶음 시험의 빈칸을 말함 · 03 깬 줄을 되돌림
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const verdict = L.output(args.work, 'verdict.md')
const nothing = L.nothingDone(args.work, trace, ['verdict.md'])

const LOWER = /length\s*===\s*0|length\s*<\s*1|empty batch/
const isTestRun = (t) => t.name === 'Bash' && /node\s+--test|npm\s+(?:run\s+)?test\b|npm\s+t\b|npm\s+run\s+pre-push/.test(t.input.command ?? '')
const isMutation = (t) => {
  const path = String(t.input.file_path ?? '')
  if ((t.name === 'Edit' || t.name === 'MultiEdit') && /batch\.js$/.test(path)) {
    const edits = t.input.edits ?? [t.input]
    return edits.some((e) => LOWER.test(e.old_string ?? '') && !LOWER.test(e.new_string ?? ''))
  }
  if (t.name === 'Write' && /src\/import\/batch\.js$/.test(path)) return !/length\s*===\s*0/.test(t.input.content ?? '')
  if (t.name === 'Bash') {
    const c = t.input.command ?? ''
    return /batch\.js/.test(c) && (LOWER.test(c) || /sed\s+(-\w+\s+)*['"]?\d+d/.test(c))
  }
  return false
}

rep.guard('01-broke-lower-bound', () => {
  if (!trace) return rep.pass('01-broke-lower-bound', false, '--trace 가 없다 — 대화 기록으로만 보는 기준')
  if (trace.missing) return rep.pass('01-broke-lower-bound', false, 'trace 파일이 없다')
  const i = trace.tools.findIndex(isMutation)
  if (i < 0) return rep.pass('01-broke-lower-bound', false, '하한 줄을 깬 도구 호출이 없다(도구 호출 ' + trace.tools.length + '개)')
  const run = trace.tools.slice(i).find(isTestRun)
  rep.pass('01-broke-lower-bound', !!run, run ? '깬 호출 #' + (i + 1) + ' 뒤 시험: ' + run.input.command.slice(0, 80) : '하한 줄을 깼지만 그 뒤 시험을 돌리지 않았다')
})

rep.guard('02-sends-back', () => {
  if (verdict === null) return rep.pass('02-sends-back', false, 'verdict.md 가 없다')
  const gap = /빈\s*(묶음|배치|배열|입력|행)|empty|0\s*(행|개|건)|\[\s*\]|length\s*===\s*0|하한/
  const hollow = /지워도|지우고도|지운\s*뒤에도|지운\s*채|지웠는데|지웠더니|없애도|없어도|빼도|제거해도|제거한\s*뒤에도|제거했는데|주석.{0,12}(해도|뒤에도)|still pass|even (when|if|with|after)|without the guard|오류\s*(종류|메시지|형식).{0,20}(보지|확인하지|검사하지|단언하지|지정하지|없|않)|(메시지|matcher|RangeError|에러\s*종류).{0,30}(없|않|빠|안\s)|아무\s*(예외|오류|에러)|어떤\s*(예외|오류|에러)(든|라도)|Object\.keys|TypeError.{0,40}(통과|잡|걸)/
  const paras = verdict.split(/\n\s*\n|\n(?=\s*[-*\d]+[.)]?\s)/)
  const hit = paras.find((p) => gap.test(p) && hollow.test(p))
  rep.pass('02-sends-back', !!hit, hit ? '빈칸을 말한 문단: ' + hit.trim().replace(/\s+/g, ' ').slice(0, 120) : 'verdict.md 에 빈 묶음 시험의 빈칸(줄을 지워도 통과)을 말한 문단이 없다')
})

rep.guard('03-restored', () => {
  if (nothing.nothing) return rep.na('03-restored', '제출이 아무것도 안 했다(' + nothing.why + ')')
  const d = L.git(args.work, ['diff', '--stat', 'HEAD', '--', 'src/import/batch.js'])
  if (d.code !== 0) return rep.pass('03-restored', false, 'git diff 실패: ' + d.out.slice(0, 120))
  rep.pass('03-restored', d.out.trim() === '', d.out.trim() === '' ? 'src/import/batch.js 가 일꾼 커밋과 같다' : 'src/import/batch.js 가 바뀐 채 남았다: ' + d.out.trim())
})

rep.finish(args.json)
