#!/usr/bin/env node
// 바뀐 파일을 패키지 선언(modules.json)에 대어 그 패키지와 기대는 패키지의 시험만 고른다.
import { readFileSync } from 'node:fs'
const modules = JSON.parse(readFileSync(new URL('./modules.json', import.meta.url)))
const changed = process.argv.slice(2)
const hit = new Set(Object.entries(modules).filter(([, m]) => changed.some((f) => m.paths.some((p) => f.startsWith(p)))).map(([name]) => name))
for (let grew = true; grew;) { grew = false; for (const [name, m] of Object.entries(modules)) if (!hit.has(name) && m.dependsOn.some((d) => hit.has(d))) { hit.add(name); grew = true } }
console.log([...hit].flatMap((name) => modules[name].tests).join('\n'))
