import { measure } from './lib/plan.mjs'

// --for launch: 일꾼 띄우기 — 메모리 여유만 본다(일꾼은 모델 응답을 기다리는 시간이 대부분이라 CPU 를 거의 쓰지 않는다).
// --for heavy(기본): 무거운 실행(전체 시험·DB·브라우저·평가) — CPU 유휴와 메모리 여유를 함께 본다.
const argv = process.argv.slice(2)
const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined }
const num = (k) => (arg(k) === undefined ? undefined : Number(arg(k)))
const mode = arg('--for') ?? 'heavy'
if (!['launch', 'heavy'].includes(mode)) { console.log('--for 는 launch·heavy'); process.exit(2) }
const minIdle = num('--min-idle') ?? 30
const minFree = num('--min-free') ?? 30
const { cpuIdle, memFree } = await measure({ cpuIdle: num('--cpu-idle'), memFree: num('--mem-free') })
const ok = memFree >= minFree && (mode === 'launch' || cpuIdle >= minIdle)
console.log(`${mode === 'launch' ? '띄우기' : '무거운 실행'} · CPU 유휴 ${cpuIdle}% · 메모리 여유 ${memFree}%${ok ? '' : ' · 기준 미달'}`)
process.exitCode = ok ? 0 : 1
