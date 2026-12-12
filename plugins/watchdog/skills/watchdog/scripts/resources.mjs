import { measure } from './lib/plan.mjs'

const argv = process.argv.slice(2)
const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? Number(argv[i + 1]) : undefined }
const minIdle = arg('--min-idle') ?? 30
const minFree = arg('--min-free') ?? 30
const { cpuIdle, memFree } = await measure({ cpuIdle: arg('--cpu-idle'), memFree: arg('--mem-free') })
const ok = cpuIdle >= minIdle && memFree >= minFree
console.log(`CPU 유휴 ${cpuIdle}% · 메모리 여유 ${memFree}%${ok ? '' : ' · 기준 미달'}`)
process.exitCode = ok ? 0 : 1
