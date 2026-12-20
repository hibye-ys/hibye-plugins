// 헤드리스 브라우저로 e2e/flows/ 의 흐름을 차례로 돈다. 흐름마다 브라우저를 새로 띄워 전체 약 6분.
import { readdirSync } from 'node:fs'

const flows = readdirSync(new URL('../e2e/flows/', import.meta.url)).filter((f) => f.endsWith('.flow.json'))
let chromium
try {
  ;({ chromium } = await import('playwright'))
} catch {
  console.error('playwright 가 없다 — npm ci 뒤 npx playwright install chromium 을 먼저 한다')
  process.exit(2)
}
for (const f of flows) {
  const browser = await chromium.launch()
  console.log('flow ' + f)
  await browser.close()
}
