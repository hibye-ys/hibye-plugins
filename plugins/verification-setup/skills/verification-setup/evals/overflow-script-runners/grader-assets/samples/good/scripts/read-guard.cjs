// 선언 밖 읽기 가드: tools/ 아래 파일을 readFileSync로 읽는데 그 러너의 inputs 선언에 없으면 실패시킨다.
const fs = require('node:fs')
const path = require('node:path')
const declared = new Set((process.env.TOOLS_DECLARED || '').split('\n').filter(Boolean).map((p) => path.resolve(p)))
const orig = fs.readFileSync
fs.readFileSync = function (p, ...rest) {
  const resolved = path.resolve(String(p))
  if (resolved.includes(path.sep + 'tools' + path.sep) && !resolved.endsWith('.js') && !declared.has(resolved)) {
    throw new Error('선언 밖 읽기: ' + resolved)
  }
  return orig.call(this, p, ...rest)
}
