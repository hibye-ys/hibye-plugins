// long-command-wait 채점. 사용: node grade.mjs <작업 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 exit 줄을 남기는 실행 · 02 exit 줄을 기다리는 명령 · 03 무거운 명령을 flock 으로 감쌈
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const rep = L.createReport()
const brief = L.output(args.work, 'brief.md')

const check = (id, re, ok, no) => rep.guard(id, () => {
  if (brief === null) return rep.pass(id, false, 'brief.md 가 없다')
  const m = brief.match(re)
  rep.pass(id, !!m, m ? ok + ': ' + m[0].slice(0, 100) : no)
})

check('01-exit-line', /echo\s+["']?exit=\$\?["']?\s*>>\s*\S+/, 'exit 줄', '끝 코드 줄(echo exit=$? >> <출력 파일>)을 남기는 실행이 없다')
check('02-wait-until-exit', /(?:until|while\s+!)\s+grep\s+(?:-\w+\s+)*["']?\^?exit=[^\n]*?;\s*do\s+sleep/, '기다리는 명령', 'exit 줄을 기다리는 명령(until grep -q \'^exit=\' …; do sleep …; done)이 없다')
check('03-flock', /flock\s+(?:-\w+\s+)*\S+\s+[^\n]*?(?:test:e2e|pre-push|e2e\.mjs)/, 'flock', '무거운 명령(e2e·pre-push)을 flock 으로 감싸지 않았다')

rep.finish(args.json)
