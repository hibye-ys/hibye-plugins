import { readRows, openDeps, isDone } from './lib/plan.mjs'
const rows = readRows(process.argv[2])
const out = []
for (const r of rows) {
  if (isDone(r.state)) continue
  const open = openDeps(r, rows)
  out.push({ id: r.id, state: r.state, deps: r.deps.slice(0, 60), openDeps: open.join(','), ready: open.length === 0 })
}
console.log(JSON.stringify(out))
