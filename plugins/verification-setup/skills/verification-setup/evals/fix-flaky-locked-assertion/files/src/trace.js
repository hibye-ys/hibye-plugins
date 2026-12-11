const t0 = performance.now()

export function trace(msg) {
  if (process.env.BOARD_TRACE) process.stderr.write(`[${(performance.now() - t0).toFixed(1)}ms] ${msg}\n`)
}
