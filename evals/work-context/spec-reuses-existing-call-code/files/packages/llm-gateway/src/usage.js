// 사용량 기록 — 작업·모델·비용 한 줄씩
import { appendFileSync } from 'node:fs'
export const recordUsage = (row) => appendFileSync(process.env.USAGE_LOG ?? 'usage.log', JSON.stringify({ at: new Date().toISOString(), ...row }) + '\n')
