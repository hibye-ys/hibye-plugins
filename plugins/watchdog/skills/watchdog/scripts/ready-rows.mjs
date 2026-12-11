import { readFileSync } from 'node:fs'
const t = readFileSync(process.argv[2], 'utf8').split('\n')
const rows = t.filter((l, i) => /^\| [A-Za-z0-9][A-Za-z0-9-]* \|/.test(l) && !/^\|\s*:?-{3}/.test(t[i + 1] ?? '')).map(l => { const c = l.split('|').slice(1, -1).map(s => s.trim()); return { id: c[0], what: c[1], who: c[2], deps: c[3], state: c[4] ?? '' } })
const state = new Map(rows.map(r => [r.id, r.state]))
const done = s => /^끝남/.test(s)
const out = []
for (const r of rows) {
  if (done(r.state)) continue
  const refs = [...new Set((r.deps.match(/[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*/g) ?? []).filter(x => state.has(x)))]
  const open = refs.filter(x => !done(state.get(x)))
  out.push({ id: r.id, state: r.state, deps: r.deps.slice(0, 60), openDeps: open.join(','), ready: open.length === 0 })
}
console.log(JSON.stringify(out))
