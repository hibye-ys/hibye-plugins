import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

// 브라우저 흉내. 실제 프로젝트에서 번들러 개발 서버와 브라우저가 하는 일을 한다:
// 화면 html 을 열고, 그 html 의 <script type="module" src> 를 불러 boot(client) 를 부른다.
// 어느 진입 파일을 여는지는 html 이 정한다.
const page = join(import.meta.dirname, '../web/index.html')

export async function openPage(client) {
  const html = readFileSync(page, 'utf8')
  const src = /<script type="module" src="([^"]+)"/.exec(html)[1]
  const mod = await import(pathToFileURL(join(dirname(page), src)).href)
  return mod.boot(client)
}
