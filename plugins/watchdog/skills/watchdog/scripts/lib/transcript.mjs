// 대화 기록(JSONL) 파일을 조각으로 나눠 줄 단위로 읽는다 — 파일 전체를 한 문자열로 읽지 않으므로 1GB 를 넘는 기록도 읽는다.
// 조각 크기는 WATCHDOG_CHUNK_BYTES(기본 8MB), 한 줄 상한은 WATCHDOG_MAX_LINE_BYTES(기본 64MB — 넘는 줄은 내용 없이 센다).
import { openSync, readSync, closeSync, statSync } from 'node:fs'

const CHUNK = Number(process.env.WATCHDOG_CHUNK_BYTES) || 8 << 20
const MAX_LINE = Number(process.env.WATCHDOG_MAX_LINE_BYTES) || 64 << 20

// start = { line, byte }: byte 위치(줄 머리)부터, 그 앞 줄 수가 line 이라고 보고 읽는다.
// each(text, no, end) — text: 줄 글(decode 가 false 거나 상한을 넘으면 null), no: 1부터 센 줄 번호, end: 그 줄 다음 byte. false 를 돌려주면 멈춘다.
// 끝 줄바꿈이 없는 마지막 줄은 아직 쓰는 중이라 넘기지 않는다. 돌려주는 값: 마지막으로 넘긴 줄의 { line, byte }.
export function eachLine(file, start, each, { decode = true } = {}) {
  const fd = openSync(file, 'r')
  const buf = Buffer.allocUnsafe(CHUNK)
  let pos = start?.byte ?? 0
  let no = start?.line ?? 0
  let last = { line: no, byte: pos }
  let parts = []
  let size = 0
  let over = false
  try {
    for (;;) {
      const n = readSync(fd, buf, 0, CHUNK, pos)
      if (n === 0) break
      const view = buf.subarray(0, n)
      let from = 0
      for (let nl = view.indexOf(10, from); nl >= 0; nl = view.indexOf(10, from)) {
        no++
        const end = pos + nl + 1
        let text = null
        if (decode && !over && size + (nl - from) <= MAX_LINE) text = (parts.length ? Buffer.concat([...parts, view.subarray(from, nl)]) : view.subarray(from, nl)).toString('utf8')
        parts = []
        size = 0
        over = false
        last = { line: no, byte: end }
        if (each(text, no, end) === false) return last
        from = nl + 1
      }
      if (decode && !over && from < n) {
        if (size + (n - from) > MAX_LINE) { over = true; parts = []; size = 0 } else { parts.push(Buffer.from(view.subarray(from, n))); size += n - from }
      }
      pos += n
    }
    return last
  } finally { closeSync(fd) }
}

// 줄 번호 want 의 끝(다음 줄 머리) 위치. hint({line, byte}, 같은 파일의 앞서 잰 자리)가 맞으면 거기서부터 센다.
// 파일이 want 줄보다 짧으면 null.
export function locate(file, want, hint) {
  if (!(want > 0)) return { line: 0, byte: 0 }
  let start = { line: 0, byte: 0 }
  const hl = Number(hint?.line), hb = Number(hint?.byte)
  if (hl > 0 && hb > 0 && hl <= want && endsLine(file, hb)) start = { line: hl, byte: hb }
  if (start.line === want) return start
  let found = null
  eachLine(file, start, (_, no, end) => { if (no === want) { found = { line: no, byte: end }; return false } }, { decode: false })
  return found
}

// byte 위치 바로 앞이 줄바꿈인가(앞서 잰 자리가 아직 줄 머리인가).
function endsLine(file, byte) {
  try {
    if (statSync(file).size < byte) return false
    const fd = openSync(file, 'r')
    try { const b = Buffer.alloc(1); return readSync(fd, b, 0, 1, byte - 1) === 1 && b[0] === 10 } finally { closeSync(fd) }
  } catch { return false }
}

// start 부터 끝까지 다 쓴 줄 수(줄 번호).
export const countLines = (file, start) => eachLine(file, start, () => {}, { decode: false }).line
